/* ==========================================
   TABLEAU DE BORD VELEC 2.7

   Horloge
   Chronometre
   GPS et statistiques
   Meteo
   Radio Internet
   Carte interactive
   Historique IndexedDB
   Exportation GPX
   Navigation trois pages
========================================== */

"use strict";


/* ==========================================
   ELEMENTS HTML
========================================== */

const el = id => document.getElementById(id);


/* ==========================================
   HORLOGE ET DATE
========================================== */

function updateClock() {

    const now = new Date();

    el("clock").textContent =
        now.toLocaleTimeString("fr-CA", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        });

    const text = now.toLocaleDateString(
        "fr-CA",
        {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    );

    el("date").textContent =
        text[0].toUpperCase() + text.slice(1);
}

updateClock();

setInterval(updateClock, 1000);


/* ==========================================
   VARIABLES DE RANDONNEE
========================================== */

let state = "ready";

let segmentStart = 0;
let elapsedStored = 0;

let tripStartTime = null;

let watchId = null;
let lastPosition = null;

let totalDistance = 0;
let currentSpeed = 0;
let maximumSpeed = 0;

let gpsMessage = "";

const routePoints = [];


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


function formatDuration(ms) {

    const seconds = Math.floor(
        Math.max(0, ms) / 1000
    );

    const h = Math.floor(seconds / 3600);

    const m = Math.floor(
        (seconds % 3600) / 60
    );

    const s = seconds % 60;

    return [h, m, s]
        .map(n => String(n).padStart(2, "0"))
        .join(":");
}


function updateDuration() {

    const text = formatDuration(elapsed());

    el("duration").textContent = text;

    el("duration2").textContent = text;

    updateStatistics();
}

setInterval(updateDuration, 1000);


/* ==========================================
   FORMATAGE DES NOMBRES
========================================== */

function formatNumber(value, decimals = 1) {

    return value.toLocaleString("fr-CA", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    });
}


/* ==========================================
   STATISTIQUES GPS
========================================== */

function averageSpeed() {

    const hours = elapsed() / 3600000;

    return hours > 0
        ? (totalDistance / 1000) / hours
        : 0;
}


function updateStatistics() {

    el("speed").textContent =
        formatNumber(currentSpeed);

    el("distance").textContent =
        formatNumber(totalDistance / 1000, 2);

    el("averageSpeed").textContent =
        formatNumber(averageSpeed());

    el("maxSpeed").textContent =
        formatNumber(maximumSpeed);
}


/* ==========================================
   ETAT DES COMMANDES
========================================== */

function updateButtons() {

    el("startTrip").disabled =
        state !== "ready";

    el("pauseTrip").disabled =
        !["running", "paused"].includes(state);

    el("stopTrip").disabled =
        !["running", "paused"].includes(state);

    el("pauseTrip").textContent =
        state === "paused"
            ? "▶ Reprendre"
            : "⏸ Pause";

    const messages = {
        ready: "Prêt à partir",
        paused: "Trajet en pause",
        finished: "Trajet terminé"
    };

    el("tripStatus").textContent =
        state === "running"
            ? (gpsMessage || "Trajet en cours")
            : messages[state];
}


/* ==========================================
   CALCUL DISTANCE GPS
========================================== */

function haversine(a, b) {

    const rad = Math.PI / 180;

    const dLat =
        (b.latitude - a.latitude) * rad;

    const dLon =
        (b.longitude - a.longitude) * rad;

    const x =
        Math.sin(dLat / 2) ** 2 +

        Math.cos(a.latitude * rad) *
        Math.cos(b.latitude * rad) *
        Math.sin(dLon / 2) ** 2;

    return 6371000 * 2 * Math.atan2(
        Math.sqrt(x),
        Math.sqrt(Math.max(0, 1 - x))
    );
}


/* ==========================================
   CALCUL DIRECTION GPS
========================================== */

function bearing(a, b) {

    const rad = Math.PI / 180;

    const lat1 = a.latitude * rad;
    const lat2 = b.latitude * rad;

    const dLon =
        (b.longitude - a.longitude) * rad;

    const y =
        Math.sin(dLon) * Math.cos(lat2);

    const x =
        Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) *
        Math.cos(lat2) *
        Math.cos(dLon);

    return (
        Math.atan2(y, x) * 180 / Math.PI + 360
    ) % 360;
}


/* ==========================================
   AFFICHAGE BOUSSOLE
========================================== */

function showHeading(deg) {

    if (!Number.isFinite(deg)) {
        return;
    }

    const names = [
        "N", "NE", "E", "SE",
        "S", "SO", "O", "NO"
    ];

    el("direction").textContent =
        names[Math.round(deg / 45) % 8];

    el("degrees").textContent =
        Math.round(deg) + "°";

    document.querySelector(".needle").style.transform =
        `translateX(-50%) rotate(${deg}deg)`;
}


/* ==========================================
   CARTE GPS PRINCIPALE
========================================== */

let map = null;
let locationMarker = null;
let routeLine = null;

let followPosition = true;

const QUEBEC = [46.8139, -71.2080];


function initializeMap() {

    if (typeof L === "undefined") {

        console.warn("Leaflet indisponible");

        return;
    }

    map = L.map("map", {
        zoomControl: true
    }).setView(QUEBEC, 12);

    L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            maxZoom: 19,
            referrerPolicy:
                "strict-origin-when-cross-origin",

            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }
    ).addTo(map);

    routeLine = L.polyline([], {
        color: "#00c8ff",
        weight: 5,
        opacity: 0.95
    }).addTo(map);

    locationMarker = L.circleMarker(
        QUEBEC,
        {
            radius: 8,
            color: "#ffffff",
            weight: 3,
            fillColor: "#008cff",
            fillOpacity: 1
        }
    );

    map.on("dragstart", () => {
        followPosition = false;
    });

    map.on("zoomstart", event => {

        if (event.originalEvent) {
            followPosition = false;
        }
    });
}


/* ==========================================
   POSITION SUR LA CARTE
========================================== */

function updateMapPosition(coords) {

    if (!map) {
        return;
    }

    const point = [
        coords.latitude,
        coords.longitude
    ];

    if (!map.hasLayer(locationMarker)) {
        locationMarker.addTo(map);
    }

    locationMarker.setLatLng(point);

    if (followPosition) {

        map.setView(
            point,
            Math.max(map.getZoom(), 15),
            { animate: false }
        );
    }
}


/* ==========================================
   AJOUT D'UN POINT AU PARCOURS
========================================== */

function addRoutePoint(coords) {

    const point = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        timestamp: coords.timestamp
    };

    routePoints.push(point);

    if (routeLine) {

        routeLine.addLatLng([
            point.latitude,
            point.longitude
        ]);
    }
}


/* ==========================================
   RECENTRER LA CARTE
========================================== */

el("centerMap").addEventListener(
    "click",
    () => {

        followPosition = true;

        if (
            map &&
            locationMarker &&
            map.hasLayer(locationMarker)
        ) {

            map.setView(
                locationMarker.getLatLng(),
                15
            );
        }
    }
);


/* ==========================================
   RECEPTION GPS - VERSION AMELIOREE
   INFO RANDONNEE
========================================== */

function gpsSuccess(position) {

    if (state !== "running") {
        return;
    }

    const c = position.coords;

    // Vérifier les coordonnées et la précision GPS
    if (
        !Number.isFinite(c.latitude) ||
        !Number.isFinite(c.longitude) ||
        !Number.isFinite(c.accuracy) ||
        c.accuracy > 35
    ) {
        gpsMessage = "GPS : précision insuffisante";
        updateButtons();
        return;
    }

    gpsMessage = "";

    const now = {
        latitude: c.latitude,
        longitude: c.longitude,
        timestamp: position.timestamp
    };

    updateMapPosition(now);

    // Première position GPS valide
    if (!lastPosition) {

        lastPosition = now;
        addRoutePoint(now);

        if (
            Number.isFinite(c.heading) &&
            c.heading >= 0
        ) {
            showHeading(c.heading);
        }

        updateButtons();
        return;
    }

    // Distance entre les deux positions
    const meters = haversine(lastPosition, now);

    // Temps écoulé
    const seconds =
        (now.timestamp - lastPosition.timestamp) / 1000;

    if (seconds <= 0) {
        return;
    }

    // Vitesse calculée à partir du GPS
    const calculatedSpeed =
        (meters / seconds) * 3.6;

    // Rejeter les déplacements manifestement aberrants
    if (calculatedSpeed > 60) {

        gpsMessage = "GPS : déplacement incohérent";
        updateButtons();
        return;
    }

    // Vitesse fournie par le capteur GPS
    const sensorSpeed =
        Number.isFinite(c.speed) && c.speed >= 0
            ? c.speed * 3.6
            : null;

    /*
       CORRECTION PRINCIPALE

       Les petits déplacements ne sont plus
       perdus par une remise à zéro du point
       de référence après cinq secondes.
    */

    if (meters >= 5) {

        totalDistance += meters;

        currentSpeed =
            sensorSpeed !== null &&
            sensorSpeed <= 60
                ? sensorSpeed
                : calculatedSpeed;

        maximumSpeed = Math.max(
            maximumSpeed,
            currentSpeed
        );

        const heading =
            Number.isFinite(c.heading) &&
            c.heading >= 0
                ? c.heading
                : bearing(lastPosition, now);

        showHeading(heading);

        addRoutePoint(now);

        // Actualiser seulement après un déplacement comptabilisé
        lastPosition = now;

    } else {

        // Conserver la position précédente
        // pour accumuler les petits déplacements

        currentSpeed =
            sensorSpeed !== null &&
            sensorSpeed <= 60
                ? sensorSpeed
                : 0;
    }

    updateStatistics();
    updateButtons();
}

/* ==========================================
   ERREURS GPS
========================================== */

function gpsError(error) {

    if (state !== "running") {
        return;
    }

    const messages = {
        1: "GPS : autorisation refusée",
        2: "GPS : position indisponible",
        3: "GPS : délai dépassé"
    };

    gpsMessage =
        messages[error.code] || "GPS : erreur";

    updateButtons();
}


/* ==========================================
   DEMARRER ET ARRETER GPS
========================================== */

function stopGPS() {

    if (watchId !== null) {

        navigator.geolocation.clearWatch(watchId);

        watchId = null;
    }
}


function startGPS() {

    stopGPS();

    lastPosition = null;

    gpsMessage = "Recherche GPS...";

    updateButtons();

    if (!navigator.geolocation) {

        gpsMessage = "GPS non disponible";

        updateButtons();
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
   INDEXEDDB - CONFIGURATION
========================================== */

const DB_NAME = "VelecDashboardDB";

const DB_VERSION = 1;

const STORE_NAME = "trips";

let database = null;

let databaseReady = false;


/* ==========================================
   OUVERTURE DE LA BASE
========================================== */

function openDatabase() {

    return new Promise((resolve, reject) => {

        if (!window.indexedDB) {

            reject(
                new Error("IndexedDB indisponible")
            );

            return;
        }

        const request =
            indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = event => {

            const db = event.target.result;

            if (
                !db.objectStoreNames.contains(
                    STORE_NAME
                )
            ) {

                db.createObjectStore(
                    STORE_NAME,
                    {
                        keyPath: "id",
                        autoIncrement: true
                    }
                );
            }
        };

        request.onsuccess = event => {

            database = event.target.result;

            database.onversionchange = () => {
                database.close();
                databaseReady = false;
            };

            databaseReady = true;

            resolve(database);
        };

        request.onerror = () => {

            reject(
                request.error ||
                new Error("Erreur IndexedDB")
            );
        };
    });
}


/* ==========================================
   ATTENDRE LA BASE
========================================== */

let databasePromise = null;

function ensureDatabase() {

    if (!databasePromise) {

        databasePromise = openDatabase()
            .catch(error => {

                databasePromise = null;

                throw error;
            });
    }

    return databasePromise;
}


/* ==========================================
   ENREGISTRER UN TRAJET
========================================== */

async function saveTrip(trip) {

    const db = await ensureDatabase();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            STORE_NAME,
            "readwrite"
        );

        const store =
            transaction.objectStore(STORE_NAME);

        const request = store.add(trip);

        let newId = null;

        request.onsuccess = () => {
            newId = request.result;
        };

        transaction.oncomplete = () => {
            resolve(newId);
        };

        transaction.onerror = () => {

            reject(
                transaction.error ||
                new Error("Enregistrement impossible")
            );
        };

        transaction.onabort = () => {

            reject(
                transaction.error ||
                new Error("Enregistrement annulé")
            );
        };
    });
}


/* ==========================================
   LIRE TOUS LES TRAJETS
========================================== */

async function getAllTrips() {

    const db = await ensureDatabase();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            STORE_NAME,
            "readonly"
        );

        const request = transaction
            .objectStore(STORE_NAME)
            .getAll();

        request.onsuccess = () => {

            const trips = request.result || [];

            trips.sort(
                (a, b) =>
                    new Date(b.startTime) -
                    new Date(a.startTime)
            );

            resolve(trips);
        };

        request.onerror = () => {

            reject(
                request.error ||
                new Error("Lecture impossible")
            );
        };
    });
}


/* ==========================================
   LIRE UN TRAJET
========================================== */

async function getTrip(id) {

    const db = await ensureDatabase();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            STORE_NAME,
            "readonly"
        );

        const request = transaction
            .objectStore(STORE_NAME)
            .get(id);

        request.onsuccess = () => {
            resolve(request.result || null);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}


/* ==========================================
   SUPPRIMER UN TRAJET
========================================== */

async function deleteTrip(id) {

    const db = await ensureDatabase();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            STORE_NAME,
            "readwrite"
        );

        transaction
            .objectStore(STORE_NAME)
            .delete(id);

        transaction.oncomplete = resolve;

        transaction.onerror = () => {
            reject(transaction.error);
        };

        transaction.onabort = () => {
            reject(transaction.error);
        };
    });
}


/* ==========================================
   EFFACER L'HISTORIQUE
========================================== */

async function deleteAllTrips() {

    const db = await ensureDatabase();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            STORE_NAME,
            "readwrite"
        );

        transaction
            .objectStore(STORE_NAME)
            .clear();

        transaction.oncomplete = resolve;

        transaction.onerror = () => {
            reject(transaction.error);
        };

        transaction.onabort = () => {
            reject(transaction.error);
        };
    });
}


/* ==========================================
   CREER LES DONNEES DU TRAJET
========================================== */

function createTripRecord() {

    return {

        startTime:
            tripStartTime || new Date().toISOString(),

        endTime:
            new Date().toISOString(),

        durationMs:
            elapsedStored,

        distanceMeters:
            totalDistance,

        averageKmh:
            averageSpeed(),

        maximumKmh:
            maximumSpeed,

        points:
            routePoints.map(point => ({
                latitude: point.latitude,
                longitude: point.longitude,
                timestamp: point.timestamp
            }))
    };
}


/* ==========================================
   DEMARRER RANDONNEE
========================================== */

el("startTrip").addEventListener(
    "click",
    () => {

        if (state !== "ready") {
            return;
        }

        tripStartTime =
            new Date().toISOString();

        segmentStart = Date.now();

        state = "running";

        startGPS();

        updateButtons();
    }
);


/* ==========================================
   PAUSE ET REPRENDRE
========================================== */

el("pauseTrip").addEventListener(
    "click",
    () => {

        if (state === "running") {

            elapsedStored = elapsed();

            state = "paused";

            currentSpeed = 0;

            stopGPS();

            lastPosition = null;

        } else if (state === "paused") {

            segmentStart = Date.now();

            state = "running";

            startGPS();
        }

        updateDuration();
        updateButtons();
    }
);


/* ==========================================
   TERMINER ET ENREGISTRER
========================================== */

el("stopTrip").addEventListener(
    "click",
    async () => {

        if (
            !["running", "paused"].includes(state)
        ) {
            return;
        }

        elapsedStored = elapsed();

        state = "finished";

        currentSpeed = 0;

        stopGPS();

        updateDuration();
        updateButtons();

        const trip = createTripRecord();

        el("tripStatus").textContent =
            "Enregistrement du trajet...";

        try {

            await saveTrip(trip);

            el("tripStatus").textContent =
                "Trajet enregistré ✓";

            await refreshHistory();

        } catch (error) {

            console.error(
                "Enregistrement du trajet :",
                error
            );

            el("tripStatus").textContent =
                "Enregistrement impossible";

            alert(
                "Le trajet n'a pas pu être enregistré. " +
                "Ne ferme pas la page avant d'avoir " +
                "vérifié le stockage."
            );
        }
    }
);


/* ==========================================
   NOUVEAU TRAJET
========================================== */

el("resetTrip").addEventListener(
    "click",
    () => {

        if (
            !confirm(
                "Préparer un nouveau trajet et remettre les statistiques à zéro ?"
            )
        ) {
            return;
        }

        stopGPS();

        state = "ready";

        segmentStart = 0;
        elapsedStored = 0;

        tripStartTime = null;

        totalDistance = 0;
        currentSpeed = 0;
        maximumSpeed = 0;

        lastPosition = null;
        gpsMessage = "";

        routePoints.length = 0;

        if (routeLine) {
            routeLine.setLatLngs([]);
        }

        if (
            locationMarker &&
            map &&
            map.hasLayer(locationMarker)
        ) {

            map.removeLayer(locationMarker);
        }

        el("direction").textContent = "--";
        el("degrees").textContent = "--°";

        document.querySelector(
            ".needle"
        ).style.transform =
            "translateX(-50%) rotate(0deg)";

        updateDuration();
        updateButtons();
    }
);


/* ==========================================
   METEO DE QUEBEC
========================================== */

const WEATHER_URL =
    "https://api.open-meteo.com/v1/forecast" +
    "?latitude=46.8139" +
    "&longitude=-71.2080" +
    "&current=temperature_2m,apparent_temperature,wind_speed_10m,weather_code,is_day" +
    "&hourly=temperature_2m,precipitation_probability,weather_code,is_day" +
    "&timezone=America%2FToronto" +
    "&forecast_days=2";


/* ==========================================
   ICONES METEO - JOUR ET NUIT
========================================== */

function weatherIcon(code, isDay = 1) {

    const night = isDay === 0;

    // Ciel dégagé
    if (code === 0) {
        return night ? "🌙" : "☀️";
    }

    // Principalement dégagé
    if (code === 1) {
        return night ? "🌙" : "🌤️";
    }

    // Partiellement nuageux
    if (code === 2) {
        return night ? "🌙☁️" : "⛅";
    }

    // Nuageux
    if (code === 3) {
        return "☁️";
    }

    // Brouillard
    if ([45, 48].includes(code)) {
        return "🌫️";
    }

    // Bruine
    if ([51, 53, 55, 56, 57].includes(code)) {
        return "🌦️";
    }

    // Pluie
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
        return "🌧️";
    }

    // Neige
    if ([71, 73, 75, 77, 85, 86].includes(code)) {
        return "🌨️";
    }

    // Orage
    if ([95, 96, 99].includes(code)) {
        return "⛈️";
    }

    return night ? "🌙" : "🌤️";
}


/* ==========================================
   FORMATAGE METEO
========================================== */

function roundUnit(value, unit) {

    return Number.isFinite(value)
        ? `${Math.round(value)}${unit}`
        : `--${unit}`;
}


function rainClass(value) {

    if (value <= 20)
        return "rain-low";

    if (value <= 50)
        return "rain-mid";

    return "rain-high";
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

        throw new Error(
            "Prévisions indisponibles"
        );
    }

    for (
        let i = startIndex;
        i < Math.min(
            startIndex + 5,
            hourly.time.length
        );
        i++
    ) {

        const item =
            document.createElement("div");

        item.className = "hour";

        const hour =
            hourly.time[i].slice(11, 13);

        const temp =
            hourly.temperature_2m[i];

        const rain =
            hourly.precipitation_probability[i];

        const code =
            hourly.weather_code[i];
        
            const isDay =
             hourly.is_day?.[i] ?? 1;

        item.innerHTML = `
            <span class="hour-time">
                ${hour} h
            </span>

            <span class="hour-icon">
                ${weatherIcon(code, isDay)}
            </span>

            <span class="hour-temp">
                ${roundUnit(temp, "°")}
            </span>

            <span class="hour-rain ${rainClass(rain ?? 0)}">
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

    try {

        const response = await fetch(
            WEATHER_URL,
            { cache: "no-store" }
        );

        if (!response.ok) {

            throw new Error(
                "HTTP " + response.status
            );
        }

        const data = await response.json();

        const current = data.current;
        const hourly = data.hourly;

        if (!current || !hourly) {

            throw new Error(
                "Données météo incomplètes"
            );
        }

        el("temperature").textContent =
            roundUnit(
                current.temperature_2m,
                "°C"
            );

        el("feelsLike").textContent =
            roundUnit(
                current.apparent_temperature,
                "°C"
            );

        el("windSpeed").textContent =
            roundUnit(
                current.wind_speed_10m,
                " km/h"
            );

        el("weatherIcon").textContent =
              weatherIcon(
        current.weather_code,
        current.is_day
    );

        const currentIndex =
            hourly.time.findIndex(
                t => t.slice(0, 13) ===
                     current.time.slice(0, 13)
            );

        el("rainChance").textContent =
            roundUnit(
                hourly.precipitation_probability[
                    currentIndex
                ],
                "%"
            );

        renderForecast(
            hourly,
            current.time
        );

        el("weatherStatus").textContent =
            "Prévisions mises à jour";

    } catch (error) {

        el("weatherStatus").textContent =
            "Météo indisponible";

        console.warn("Météo :", error);
    }
}

updateWeather();

setInterval(
    updateWeather,
    15 * 60 * 1000
);


/* ==========================================
   RADIO INTERNET
========================================== */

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


const stationButtons = [
    ...document.querySelectorAll(".station")
];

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

    stationButtons.forEach(
        (button, i) => {

            button.classList.toggle(
                "active",
                i === selectedStation
            );
        }
    );

    el("stationName").textContent =
        stations[selectedStation].name;

    el("playPause").textContent =
        radioPlaying ? "❚❚" : "▶";

    el("playPause").disabled =
        radioLoading;

    el("playPause").setAttribute(
        "aria-label",
        radioPlaying ? "Pause" : "Lecture"
    );
}


/* ==========================================
   ARRET RADIO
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
   LECTURE RADIO
========================================== */

async function playRadio() {

    const station =
        stations[selectedStation];

    if (!station.url) {

        el("radioStatus").textContent =
            "En attente du flux OHdio";

        return;
    }

    const request = ++playRequest;

    radioLoading = true;
    radioPlaying = false;

    el("radioStatus").textContent =
        "Connexion à la station...";

    updateRadioDisplay();

    try {

        await radio.play();

        if (request !== playRequest) {
            return;
        }

        radioPlaying = true;
        radioLoading = false;

        el("radioStatus").textContent =
            "Lecture en direct";

        updateRadioDisplay();

    } catch (error) {

        if (request !== playRequest) {
            return;
        }

        radioPlaying = false;
        radioLoading = false;

        el("radioStatus").textContent =
            "Lecture impossible : vérifier le flux";

        console.warn("Radio :", error);

        updateRadioDisplay();
    }
}


/* ==========================================
   SELECTION STATION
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

        el("radioStatus").textContent =
            "En attente du flux OHdio";

        updateRadioDisplay();
        return;
    }

    radio.src = station.url;

    el("radioStatus").textContent =
        "Station sélectionnée";

    updateRadioDisplay();

    if (wasPlaying) {
        playRadio();
    }
}


stationButtons.forEach(
    (button, i) => {

        button.addEventListener(
            "click",
            () => selectStation(i)
        );
    }
);


/* ==========================================
   BOUTON LECTURE PAUSE
========================================== */

el("playPause").addEventListener(
    "click",
    () => {

        const station =
            stations[selectedStation];

        if (!station.url) {

            el("radioStatus").textContent =
                "En attente du flux OHdio";

            return;
        }

        if (radioPlaying) {

            playRequest++;

            radio.pause();

            radioPlaying = false;
            radioLoading = false;

            el("radioStatus").textContent =
                "Lecture en pause";

            updateRadioDisplay();

        } else {

            if (!radio.src) {
                radio.src = station.url;
            }

            playRadio();
        }
    }
);


radio.addEventListener(
    "playing",
    () => {

        radioPlaying = true;
        radioLoading = false;

        el("radioStatus").textContent =
            "Lecture en direct";

        updateRadioDisplay();
    }
);


radio.addEventListener(
    "waiting",
    () => {

        if (radioPlaying) {

            el("radioStatus").textContent =
                "Mise en mémoire tampon...";
        }
    }
);


radio.addEventListener(
    "error",
    () => {

        if (!radio.getAttribute("src")) {
            return;
        }

        playRequest++;

        radioPlaying = false;
        radioLoading = false;

        el("radioStatus").textContent =
            "Flux indisponible";

        updateRadioDisplay();
    }
);


radio.src = stations[0].url;

el("radioStatus").textContent =
    "Prêt pour la lecture";

updateRadioDisplay();


/* ==========================================
   HISTORIQUE - VARIABLES
========================================== */

let selectedTripId = null;

let historyMap = null;

let historyRouteLine = null;


/* ==========================================
   FORMATAGE DATE
========================================== */

function formatTripDate(iso) {

    return new Date(iso).toLocaleString(
        "fr-CA",
        {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        }
    );
}


/* ==========================================
   LISTE DES RANDONNEES
========================================== */

async function refreshHistory() {

    const list = el("historyList");

    try {

        const trips = await getAllTrips();

        list.replaceChildren();

        if (trips.length === 0) {

            const empty =
                document.createElement("div");

            empty.className = "history-empty";

            empty.innerHTML = `
                <span class="history-empty-icon">
                    🚴
                </span>

                <strong>
                    Aucun trajet enregistré
                </strong>

                <p>
                    Tes randonnées apparaîtront ici
                    lorsque tu appuieras sur Terminer.
                </p>
            `;

            list.append(empty);

        } else {

            trips.forEach(trip => {

                const button =
                    document.createElement("button");

                button.type = "button";

                button.className =
                    "history-trip";

                if (trip.id === selectedTripId) {

                    button.classList.add(
                        "selected"
                    );
                }

                const durationText =
                    formatDuration(trip.durationMs);

                button.innerHTML = `
                    <span class="history-trip-icon">
                        🗺️
                    </span>

                    <span class="history-trip-info">

                        <span class="history-trip-date">
                            ${formatTripDate(trip.startTime)}
                        </span>

                        <span class="history-trip-metrics">

                            <span>
                                📏 ${formatNumber(
                                    trip.distanceMeters / 1000,
                                    2
                                )} km
                            </span>

                            <span>
                                ⏱️ ${durationText}
                            </span>

                            <span>
                                📊 ${formatNumber(
                                    trip.averageKmh
                                )} km/h
                            </span>

                            <span>
                                🏁 ${formatNumber(
                                    trip.maximumKmh
                                )} km/h
                            </span>

                        </span>

                    </span>

                    <span class="history-trip-arrow">
                        ❯
                    </span>
                `;

                button.addEventListener(
                    "click",
                    () => showTripDetails(trip.id)
                );

                list.append(button);
            });
        }

        updateHistorySummary(trips);

    } catch (error) {

        console.error(
            "Historique :",
            error
        );

        list.textContent =
            "Impossible de charger l'historique.";
    }
}


/* ==========================================
   TOTAUX DE L'HISTORIQUE
========================================== */

function updateHistorySummary(trips) {

    const totalMeters = trips.reduce(
        (sum, trip) =>
            sum + trip.distanceMeters,
        0
    );

    const totalMs = trips.reduce(
        (sum, trip) =>
            sum + trip.durationMs,
        0
    );

    const totalHours =
        totalMs / 3600000;

    const average =
        totalHours > 0
            ? (totalMeters / 1000) / totalHours
            : 0;

    el("historyCount").textContent =
        trips.length;

    el("historyDistance").textContent =
        formatNumber(totalMeters / 1000, 2) +
        " km";

    el("historyDuration").textContent =
        formatDuration(totalMs);

    el("historyAverage").textContent =
        formatNumber(average) + " km/h";
}


/* ==========================================
   CARTE D'UN ANCIEN TRAJET
========================================== */

function initializeHistoryMap() {

    if (typeof L === "undefined") {
        return;
    }

    if (historyMap) {
        return;
    }

    historyMap = L.map(
        "historyMap",
        {
            zoomControl: true
        }
    ).setView(QUEBEC, 12);

    L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            maxZoom: 19,
            referrerPolicy:
                "strict-origin-when-cross-origin",

            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }
    ).addTo(historyMap);

    historyRouteLine = L.polyline(
        [],
        {
            color: "#ff4040",
            weight: 5,
            opacity: 0.95
        }
    ).addTo(historyMap);
}


/* ==========================================
   AFFICHER DETAILS D'UN TRAJET
========================================== */

async function showTripDetails(id) {

    try {

        const trip = await getTrip(id);

        if (!trip) {
            return;
        }

        selectedTripId = id;

        const detail = el("historyDetail");

        detail.hidden = false;

        el("historyDetailStats").textContent =
            `${formatTripDate(trip.startTime)} | ` +
            `${formatNumber(
                trip.distanceMeters / 1000,
                2
            )} km | ` +
            `${formatDuration(trip.durationMs)} | ` +
            `Moyenne : ${formatNumber(
                trip.averageKmh
            )} km/h | ` +
            `Maximum : ${formatNumber(
                trip.maximumKmh
            )} km/h`;

        initializeHistoryMap();

        if (historyMap && historyRouteLine) {

            const points = trip.points.map(
                point => [
                    point.latitude,
                    point.longitude
                ]
            );

            historyRouteLine.setLatLngs(points);

            setTimeout(() => {

                historyMap.invalidateSize();

                if (points.length > 1) {

                    historyMap.fitBounds(
                        historyRouteLine.getBounds(),
                        {
                            padding: [20, 20]
                        }
                    );

                } else if (points.length === 1) {

                    historyMap.setView(
                        points[0],
                        15
                    );
                }

            }, 150);
        }

        await refreshHistory();

        detail.scrollIntoView({
            behavior: "smooth",
            block: "nearest"
        });

    } catch (error) {

        console.error(
            "Détails du trajet :",
            error
        );

        alert(
            "Impossible d'afficher ce trajet."
        );
    }
}


/* ==========================================
   FERMER DETAILS
========================================== */

function closeTripDetails() {

    selectedTripId = null;

    el("historyDetail").hidden = true;
}


el("closeHistoryDetail").addEventListener(
    "click",
    async () => {

        closeTripDetails();

        await refreshHistory();
    }
);


/* ==========================================
   FORMAT GPX
========================================== */

function escapeXML(value) {

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}


/* ==========================================
   CREER FICHIER GPX
========================================== */

function createGPX(trip) {

    const points = trip.points || [];

    const trackPoints = points.map(
        point => {

            const time =
                new Date(point.timestamp)
                    .toISOString();

            return `
                <trkpt
                    lat="${point.latitude}"
                    lon="${point.longitude}"
                >
                    <time>${time}</time>
                </trkpt>
            `;
        }
    ).join("\n");

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx
    version="1.1"
    creator="Tableau de bord Velec"
    xmlns="http://www.topografix.com/GPX/1/1"
>
    <metadata>
        <name>
            ${escapeXML(
                "Randonnée Velec"
            )}
        </name>
    </metadata>

    <trk>
        <name>
            ${escapeXML(
                "Randonnée du " +
                formatTripDate(trip.startTime)
            )}
        </name>

        <trkseg>
            ${trackPoints}
        </trkseg>
    </trk>
</gpx>`;
}


/* ==========================================
   TELECHARGER UN FICHIER
========================================== */

function downloadFile(content, filename) {

    const blob = new Blob(
        [content],
        {
            type:
                "application/gpx+xml;charset=utf-8"
        }
    );

    const url =
        URL.createObjectURL(blob);

    const link =
        document.createElement("a");

    link.href = url;

    link.download = filename;

    document.body.append(link);

    link.click();

    link.remove();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 60000);
}


/* ==========================================
   NOM DU FICHIER GPX
========================================== */

function tripFilename(trip) {

    const date = new Date(
        trip.startTime
    );

    const stamp = [
        date.getFullYear(),
        String(date.getMonth() + 1)
            .padStart(2, "0"),
        String(date.getDate())
            .padStart(2, "0")
    ].join("-");

    const hour = [
        String(date.getHours())
            .padStart(2, "0"),
        String(date.getMinutes())
            .padStart(2, "0")
    ].join("");

    return `Velec_${stamp}_${hour}_${trip.id}.gpx`;
}


/* ==========================================
   EXPORTER UN TRAJET
========================================== */

async function exportTrip(id) {

    try {

        const trip = await getTrip(id);

        if (!trip) {
            return;
        }

        if (!trip.points || trip.points.length === 0) {

            alert(
                "Ce trajet ne contient aucun point GPS."
            );

            return;
        }

        downloadFile(
            createGPX(trip),
            tripFilename(trip)
        );

    } catch (error) {

        console.error(
            "Exportation GPX :",
            error
        );

        alert(
            "Impossible d'exporter ce trajet."
        );
    }
}


/* ==========================================
   EXPORTER TRAJET SELECTIONNE
========================================== */

el("exportSelectedTrip").addEventListener(
    "click",
    async () => {

        if (selectedTripId === null) {
            return;
        }

        await exportTrip(selectedTripId);
    }
);


/* ==========================================
   EXPORTER TOUT L'HISTORIQUE
========================================== */

el("exportHistory").addEventListener(
    "click",
    async () => {

        try {

            const trips = await getAllTrips();

            if (trips.length === 0) {

                alert(
                    "Aucun trajet à exporter."
                );

                return;
            }

            /*
               Un fichier GPX par trajet.
               Certains navigateurs peuvent
               demander une autorisation
               pour plusieurs telechargements.
            */

            for (const trip of trips) {

                if (
                    trip.points &&
                    trip.points.length > 0
                ) {

                    downloadFile(
                        createGPX(trip),
                        tripFilename(trip)
                    );
                }
            }

        } catch (error) {

            console.error(
                "Exportation historique :",
                error
            );

            alert(
                "Impossible d'exporter l'historique."
            );
        }
    }
);


/* ==========================================
   SUPPRIMER TRAJET SELECTIONNE
========================================== */

el("deleteSelectedTrip").addEventListener(
    "click",
    async () => {

        if (selectedTripId === null) {
            return;
        }

        if (
            !confirm(
                "Supprimer définitivement ce trajet ?"
            )
        ) {
            return;
        }

        try {

            await deleteTrip(selectedTripId);

            closeTripDetails();

            await refreshHistory();

        } catch (error) {

            console.error(
                "Suppression trajet :",
                error
            );

            alert(
                "Impossible de supprimer ce trajet."
            );
        }
    }
);


/* ==========================================
   EFFACER TOUT L'HISTORIQUE
========================================== */

el("clearHistory").addEventListener(
    "click",
    async () => {

        const trips = await getAllTrips();

        if (trips.length === 0) {

            alert(
                "L'historique est déjà vide."
            );

            return;
        }

        if (
            !confirm(
                "ATTENTION ! Supprimer définitivement " +
                "tous les trajets enregistrés ?"
            )
        ) {
            return;
        }

        try {

            await deleteAllTrips();

            closeTripDetails();

            await refreshHistory();

        } catch (error) {

            console.error(
                "Suppression historique :",
                error
            );

            alert(
                "Impossible d'effacer l'historique."
            );
        }
    }
);


/* ==========================================
   NAVIGATION TROIS PAGES
========================================== */

let currentPage = 1;


function showPage(number) {

    if (
        number < 1 ||
        number > 3
    ) {
        return;
    }

    currentPage = number;

    for (let i = 1; i <= 3; i++) {

        el("page" + i).classList.toggle(
            "active",
            i === number
        );

        el("dot" + i).classList.toggle(
            "active",
            i === number
        );

        if (i === number) {

            el("dot" + i).setAttribute(
                "aria-current",
                "page"
            );

        } else {

            el("dot" + i).removeAttribute(
                "aria-current"
            );
        }
    }

    el("previousPage").disabled =
        number === 1;

    el("nextPage").disabled =
        number === 3;

    if (number === 2 && map) {

        setTimeout(() => {
            map.invalidateSize();
        }, 100);
    }

    if (number === 3) {

        refreshHistory();

        if (
            historyMap &&
            !el("historyDetail").hidden
        ) {

            setTimeout(() => {
                historyMap.invalidateSize();
            }, 100);
        }
    }
}


/* ==========================================
   BOUTONS NAVIGATION
========================================== */

el("previousPage").addEventListener(
    "click",
    () => {

        showPage(currentPage - 1);
    }
);


el("nextPage").addEventListener(
    "click",
    () => {

        showPage(currentPage + 1);
    }
);


for (let i = 1; i <= 3; i++) {

    el("dot" + i).addEventListener(
        "click",
        () => showPage(i)
    );
}


/* ==========================================
   GLISSEMENT HORIZONTAL
========================================== */

let touchStartX = 0;
let touchStartY = 0;

let swipeAllowed = false;


document.addEventListener(
    "touchstart",
    event => {

        if (
            event.target.closest(
                "#map, #historyMap, #centerMap"
            )
        ) {

            swipeAllowed = false;
            return;
        }

        swipeAllowed = true;

        touchStartX =
            event.changedTouches[0].screenX;

        touchStartY =
            event.changedTouches[0].screenY;

    },
    { passive: true }
);


document.addEventListener(
    "touchend",
    event => {

        if (!swipeAllowed) {
            return;
        }

        swipeAllowed = false;

        const deltaX =
            event.changedTouches[0].screenX -
            touchStartX;

        const deltaY =
            event.changedTouches[0].screenY -
            touchStartY;

        if (
            Math.abs(deltaX) < 80 ||
            Math.abs(deltaX) <
            Math.abs(deltaY) * 1.5
        ) {
            return;
        }

        if (deltaX < 0) {

            showPage(
                Math.min(currentPage + 1, 3)
            );

        } else {

            showPage(
                Math.max(currentPage - 1, 1)
            );
        }

    },
    { passive: true }
);


/* ==========================================
   INITIALISATION
========================================== */

async function initializeDashboard() {

    initializeMap();

    updateDuration();

    updateButtons();

    updateStatistics();

    showPage(1);

    try {

        await ensureDatabase();

        await refreshHistory();

        console.log(
            "Tableau de bord Velec 2.7 prêt"
        );

    } catch (error) {

        console.error(
            "Initialisation IndexedDB :",
            error
        );

        el("historyList").textContent =
            "Stockage local indisponible.";
    }
}


initializeDashboard();


/* ==========================================
   FIN TABLEAU DE BORD VELEC 2.7
========================================== */