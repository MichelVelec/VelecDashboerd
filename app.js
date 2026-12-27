/* ==========================================
   VELEC DASHBOARD 2.5
   Horloge, chronometre, GPS, meteo et radio
========================================== */

"use strict";


/* ==========================================
   ELEMENTS HTML
========================================== */

const el = id => document.getElementById(id);

const clock = el("clock");
const date = el("date");
const duration = el("duration");
const direction = el("direction");
const degrees = el("degrees");

const needle = document.querySelector(".needle");

const start = el("startTrip");
const pause = el("pauseTrip");
const stop = el("stopTrip");
const reset = el("resetTrip");

const status = el("tripStatus");


/* ==========================================
   HORLOGE ET DATE
========================================== */

function updateClock() {

    const now = new Date();

    clock.textContent = now.toLocaleTimeString(
        "fr-CA",
        {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        }
    );

    const d = now.toLocaleDateString(
        "fr-CA",
        {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    );

    date.textContent =
        d[0].toUpperCase() + d.slice(1);
}

updateClock();

setInterval(updateClock, 1000);


/* ==========================================
   VARIABLES RANDONNEE
========================================== */

let state = "ready";

let segmentStart = 0;
let elapsedStored = 0;

let watchId = null;
let lastPosition = null;

let gpsMessage = "";


/* ==========================================
   CHRONOMETRE
========================================== */

function elapsed() {

    return elapsedStored +
        (
            state === "running"
                ? Date.now() - segmentStart
                : 0
        );
}


function updateDuration() {

    const seconds = Math.floor(
        Math.max(0, elapsed()) / 1000
    );

    const h = Math.floor(seconds / 3600);

    const m = Math.floor(
        (seconds % 3600) / 60
    );

    const s = seconds % 60;

    duration.textContent = [h, m, s]
        .map(n => String(n).padStart(2, "0"))
        .join(":");
}

setInterval(updateDuration, 1000);

updateDuration();


/* ==========================================
   ETAT DES BOUTONS
========================================== */

function buttons() {

    start.disabled = state !== "ready";

    pause.disabled =
        !["running", "paused"].includes(state);

    stop.disabled =
        !["running", "paused"].includes(state);

    pause.textContent =
        state === "paused"
            ? "▶ Reprendre"
            : "⏸ Pause";

    const messages = {
        ready: "Prêt à partir",
        paused: "Trajet en pause",
        finished: "Trajet terminé"
    };

    status.textContent =
        state === "running"
            ? (gpsMessage || "Trajet en cours")
            : messages[state];
}


/* ==========================================
   CALCUL DU CAP GPS
========================================== */

function bearing(a, b) {

    const rad = Math.PI / 180;

    const lat1 = a.latitude * rad;
    const lat2 = b.latitude * rad;

    const dl =
        (b.longitude - a.longitude) * rad;

    const y =
        Math.sin(dl) * Math.cos(lat2);

    const x =
        Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) *
        Math.cos(lat2) *
        Math.cos(dl);

    return (
        Math.atan2(y, x) * 180 / Math.PI + 360
    ) % 360;
}


/* ==========================================
   DISTANCE GPS POUR FILTRAGE
========================================== */

function haversine(a, b) {

    const rad = Math.PI / 180;

    const dl =
        (b.latitude - a.latitude) * rad;

    const doLon =
        (b.longitude - a.longitude) * rad;

    const x =
        Math.sin(dl / 2) ** 2 +

        Math.cos(a.latitude * rad) *
        Math.cos(b.latitude * rad) *
        Math.sin(doLon / 2) ** 2;

    return 6371000 * 2 * Math.atan2(
        Math.sqrt(x),
        Math.sqrt(Math.max(0, 1 - x))
    );
}


/* ==========================================
   BOUSSOLE GPS
========================================== */

function showHeading(deg) {

    if (!Number.isFinite(deg)) {
        return;
    }

    const names = [
        "N", "NE", "E", "SE",
        "S", "SO", "O", "NO"
    ];

    direction.textContent =
        names[Math.round(deg / 45) % 8];

    degrees.textContent =
        Math.round(deg) + "°";

    needle.style.transform =
        `translateX(-50%) rotate(${deg}deg)`;
}


/* ==========================================
   RECEPTION GPS
========================================== */

function gpsSuccess(p) {

    if (state !== "running") {
        return;
    }

    const c = p.coords;

    if (
        !Number.isFinite(c.accuracy) ||
        c.accuracy > 35
    ) {

        gpsMessage =
            "GPS : précision insuffisante";

        buttons();
        return;
    }

    gpsMessage = "";

    const now = {
        latitude: c.latitude,
        longitude: c.longitude,
        timestamp: p.timestamp
    };

    if (lastPosition) {

        const meters =
            haversine(lastPosition, now);

        const seconds =
            (now.timestamp -
             lastPosition.timestamp) / 1000;

        if (seconds > 0 && meters >= 5) {

            const kmh =
                meters / seconds * 3.6;

            if (kmh <= 60) {

                const head =
                    Number.isFinite(c.heading) &&
                    c.heading >= 0

                    ? c.heading

                    : bearing(lastPosition, now);

                showHeading(head);
            }

            lastPosition = now;

        } else if (seconds > 30) {

            lastPosition = now;
        }

    } else {

        lastPosition = now;

        if (
            Number.isFinite(c.heading) &&
            c.heading >= 0
        ) {
            showHeading(c.heading);
        }
    }

    buttons();
}


/* ==========================================
   ERREURS GPS
========================================== */

function gpsError(err) {

    if (state !== "running") {
        return;
    }

    const messages = {
        1: "GPS : autorisation refusée",
        2: "GPS : position indisponible",
        3: "GPS : délai dépassé"
    };

    gpsMessage =
        messages[err.code] || "GPS : erreur";

    buttons();
}


/* ==========================================
   DEMARRER ET ARRETER GPS
========================================== */

function stopGPS() {

    if (watchId !== null) {

        navigator.geolocation.clearWatch(
            watchId
        );

        watchId = null;
    }
}


function startGPS() {

    stopGPS();

    lastPosition = null;

    gpsMessage = "Recherche GPS...";

    buttons();

    if (!navigator.geolocation) {

        gpsMessage = "GPS non disponible";

        buttons();
        return;
    }

    watchId =
        navigator.geolocation.watchPosition(
            gpsSuccess,
            gpsError,
            {
                enableHighAccuracy: true,
                maximumAge: 0,
                timeout: 15000
            }
        );
}


/* ==========================================
   DEMARRER RANDONNEE
========================================== */

start.addEventListener("click", () => {

    if (state !== "ready") {
        return;
    }

    segmentStart = Date.now();

    state = "running";

    startGPS();

    buttons();
});


/* ==========================================
   PAUSE ET REPRENDRE
========================================== */

pause.addEventListener("click", () => {

    if (state === "running") {

        elapsedStored = elapsed();

        state = "paused";

        stopGPS();

        lastPosition = null;

    } else if (state === "paused") {

        segmentStart = Date.now();

        state = "running";

        startGPS();
    }

    updateDuration();

    buttons();
});


/* ==========================================
   TERMINER RANDONNEE
========================================== */

stop.addEventListener("click", () => {

    if (
        !["running", "paused"].includes(state)
    ) {
        return;
    }

    elapsedStored = elapsed();

    state = "finished";

    stopGPS();

    updateDuration();

    buttons();
});


/* ==========================================
   NOUVEAU TRAJET
========================================== */

reset.addEventListener("click", () => {

    if (!confirm(
        "Remettre le chronomètre à zéro et préparer un nouveau trajet ?"
    )) {
        return;
    }

    stopGPS();

    state = "ready";

    elapsedStored = 0;
    segmentStart = 0;

    lastPosition = null;
    gpsMessage = "";

    direction.textContent = "--";
    degrees.textContent = "--°";

    needle.style.transform =
        "translateX(-50%) rotate(0deg)";

    updateDuration();

    buttons();
});

buttons();


/* ==========================================
   METEO DE QUEBEC
========================================== */

const WEATHER_URL =
    "https://api.open-meteo.com/v1/forecast" +
    "?latitude=46.8139" +
    "&longitude=-71.2080" +
    "&current=temperature_2m,apparent_temperature,wind_speed_10m,weather_code" +
    "&hourly=temperature_2m,precipitation_probability,weather_code" +
    "&timezone=America%2FToronto" +
    "&forecast_days=2";


/* ==========================================
   ICONES METEO
========================================== */

function icon(code) {

    if (code === 0) return "☀️";

    if ([1, 2].includes(code)) return "🌤️";

    if (code === 3) return "☁️";

    if ([45, 48].includes(code)) return "🌫️";

    if ([51, 53, 55, 56, 57].includes(code))
        return "🌦️";

    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code))
        return "🌧️";

    if ([71, 73, 75, 77, 85, 86].includes(code))
        return "🌨️";

    if ([95, 96, 99].includes(code))
        return "⛈️";

    return "🌤️";
}


/* ==========================================
   COULEUR PROBABILITE DE PLUIE
========================================== */

function rainClass(n) {

    if (n <= 20) return "rain-low";

    if (n <= 50) return "rain-mid";

    return "rain-high";
}


/* ==========================================
   FORMATAGE
========================================== */

function roundUnit(v, unit) {

    return Number.isFinite(v)
        ? `${Math.round(v)}${unit}`
        : `--${unit}`;
}


/* ==========================================
   PLUIE HEURE ACTUELLE
========================================== */

function setRainCurrent(hourly, currentTime) {

    const i = hourly.time.findIndex(
        t => t.slice(0, 13) ===
             currentTime.slice(0, 13)
    );

    const val =
        hourly.precipitation_probability[i];

    el("rainChance").textContent =
        roundUnit(val, "%");
}


/* ==========================================
   PREVISIONS CINQ HEURES
========================================== */

function renderForecast(hourly, currentTime) {

    const grid = el("forecast");

    grid.replaceChildren();

    const startIndex = hourly.time.findIndex(
        t => t > currentTime.slice(0, 13) + ":59"
    );

    if (startIndex < 0) {
        throw Error(
            "Prévisions horaires indisponibles"
        );
    }

    for (
        let i = startIndex;
        i < Math.min(startIndex + 5, hourly.time.length);
        i++
    ) {

        const hour =
            hourly.time[i].slice(11, 13);

        const temp =
            hourly.temperature_2m[i];

        const rain =
            hourly.precipitation_probability[i];

        const code =
            hourly.weather_code[i];

        const item =
            document.createElement("div");

        item.className = "hour";

        item.innerHTML = `
            <span class="hour-time">
                ${hour} h
            </span>

            <span class="hour-icon"
                  aria-hidden="true">
                ${icon(code)}
            </span>

            <span class="hour-temp">
                ${roundUnit(temp, "°")}
            </span>

            <span class="hour-rain ${rainClass(
                Number.isFinite(rain) ? rain : 0
            )}">
                💧 ${roundUnit(rain, "%")}
            </span>
        `;

        grid.append(item);
    }
}


/* ==========================================
   RECUPERATION METEO
========================================== */

async function updateWeather() {

    const label = el("weatherStatus");

    try {

        const res = await fetch(
            WEATHER_URL,
            { cache: "no-store" }
        );

        if (!res.ok) {
            throw Error("HTTP " + res.status);
        }

        const data = await res.json();

        if (!data.current || !data.hourly) {
            throw Error("Réponse incomplète");
        }

        const c = data.current;

        el("temperature").textContent =
            roundUnit(c.temperature_2m, "°C");

        el("feelsLike").textContent =
            roundUnit(c.apparent_temperature, "°C");

        el("windSpeed").textContent =
            roundUnit(c.wind_speed_10m, " km/h");

        el("weatherIcon").textContent =
            icon(c.weather_code);

        setRainCurrent(
            data.hourly,
            c.time
        );

        renderForecast(
            data.hourly,
            c.time
        );

        label.textContent =
            "Prévisions mises à jour";

    } catch (e) {

        label.textContent =
            "Météo indisponible : vérifier Internet";

        console.warn(
            "Météo :",
            e.message
        );
    }
}

updateWeather();

setInterval(
    updateWeather,
    15 * 60 * 1000
);


/* ==========================================
   RADIO INTERNET - VERSION 2.5
========================================== */

/*
   Les trois premieres stations utilisent
   leurs flux audio Internet.

   Les deux stations OHdio seront activees
   lorsque Radio-Canada aura fourni
   les adresses de diffusion compatibles.
*/

const stations = [

    {
        name: "CHOI Radio X 98,1 FM",
        url: "https://lb0-stream.radiox981.ca/choi.mp3"
    },

    {
        name: "Rouge FM 107,5",
        url: "https://playerservices.streamtheworld.com/api/livestream-redirect/CITFFM.mp3"
    },

    {
        name: "ÉNERGIE 98,9 FM",
        url: "https://playerservices.streamtheworld.com/api/livestream-redirect/CHIKFM.mp3"
    },

    {
        name: "OHdio Rock",
        url: null
    },

    {
        name: "OHdio Country",
        url: null
    }

];


/* ==========================================
   ELEMENTS RADIO
========================================== */

const stationButtons = [
    ...document.querySelectorAll(".station")
];

const stationName = el("stationName");
const radioStatus = el("radioStatus");
const playPause = el("playPause");


/* ==========================================
   LECTEUR AUDIO
========================================== */

const radio = new Audio();

radio.preload = "none";

let selectedStation = 0;
let radioPlaying = false;
let radioLoading = false;
let playRequest = 0;


/* ==========================================
   AFFICHAGE RADIO
========================================== */

function updateRadioDisplay() {

    stationButtons.forEach((button, i) => {

        button.classList.toggle(
            "active",
            i === selectedStation
        );
    });

    stationName.textContent =
        stations[selectedStation].name;

    playPause.textContent =
        radioPlaying ? "❚❚" : "▶";

    playPause.setAttribute(
        "aria-label",
        radioPlaying ? "Pause" : "Lecture"
    );

    playPause.disabled = radioLoading;
}


/* ==========================================
   ARRETER LA RADIO
========================================== */

function stopRadio() {

    playRequest++;

    radio.pause();

    radioPlaying = false;
    radioLoading = false;

    radio.removeAttribute("src");
    radio.load();

    updateRadioDisplay();
}


/* ==========================================
   DEMARRER LA RADIO
========================================== */

async function playRadio() {

    const station = stations[selectedStation];

    if (!station.url) {

        radioStatus.textContent =
            "En attente du flux OHdio";

        radioPlaying = false;
        radioLoading = false;

        updateRadioDisplay();
        return;
    }

    const request = ++playRequest;

    radioLoading = true;
    radioPlaying = false;

    radioStatus.textContent =
        "Connexion à la station...";

    updateRadioDisplay();

    try {

        const result = radio.play();

        if (
            result &&
            typeof result.then === "function"
        ) {
            await result;
        }

        if (request !== playRequest) {
            return;
        }

        radioLoading = false;
        radioPlaying = true;

        radioStatus.textContent =
            "Lecture en direct";

        updateRadioDisplay();

    } catch (error) {

        if (request !== playRequest) {
            return;
        }

        radioLoading = false;
        radioPlaying = false;

        radioStatus.textContent =
            "Lecture impossible : vérifier le flux";

        console.warn(
            "Erreur radio :",
            error
        );

        updateRadioDisplay();
    }
}


/* ==========================================
   SELECTION D'UNE STATION
========================================== */

function selectStation(index) {

    if (!stations[index]) {
        return;
    }

    const wasPlaying =
        radioPlaying || radioLoading;

    stopRadio();

    selectedStation = index;

    const station = stations[index];

    if (!station.url) {

        radioStatus.textContent =
            "En attente du flux OHdio";

        updateRadioDisplay();
        return;
    }

    radio.src = station.url;

    radioStatus.textContent =
        "Station sélectionnée";

    updateRadioDisplay();

    if (wasPlaying) {
        playRadio();
    }
}


/* ==========================================
   BOUTONS DES CINQ STATIONS
========================================== */

stationButtons.forEach((button, i) => {

    button.addEventListener("click", () => {

        selectStation(i);

    });

});


/* ==========================================
   BOUTON LECTURE / PAUSE
========================================== */

playPause.addEventListener("click", () => {

    const station = stations[selectedStation];

    if (!station.url) {

        radioStatus.textContent =
            "En attente du flux OHdio";

        return;
    }

    if (radioPlaying) {

        playRequest++;

        radio.pause();

        radioPlaying = false;
        radioLoading = false;

        radioStatus.textContent =
            "Lecture en pause";

        updateRadioDisplay();

    } else {

        if (!radio.src) {
            radio.src = station.url;
        }

        playRadio();
    }
});


/* ==========================================
   EVENEMENTS AUDIO
========================================== */

radio.addEventListener("waiting", () => {

    if (radioPlaying) {

        radioStatus.textContent =
            "Mise en mémoire tampon...";
    }
});


radio.addEventListener("playing", () => {

    radioStatus.textContent =
        "Lecture en direct";

    radioPlaying = true;
    radioLoading = false;

    updateRadioDisplay();
});


radio.addEventListener("pause", () => {

    if (!radioPlaying) {
        return;
    }

    radioPlaying = false;
    radioLoading = false;

    radioStatus.textContent =
        "Lecture en pause";

    updateRadioDisplay();
});


radio.addEventListener("error", () => {

    if (!radio.getAttribute("src")) {
        return;
    }

    playRequest++;

    radioPlaying = false;
    radioLoading = false;

    radioStatus.textContent =
        "Flux indisponible";

    updateRadioDisplay();
});


/* ==========================================
   INITIALISATION RADIO
========================================== */

radio.src = stations[0].url;

radioStatus.textContent =
    "Prêt pour la lecture";

updateRadioDisplay();


/* ==========================================
   FIN VELEC DASHBOARD 2.5
========================================== */