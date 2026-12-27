/* TABLEAU DE BORD VELEC 2.6 */
"use strict";

const el = id => document.getElementById(id);

/* HORLOGE */

function updateClock() {
    const now = new Date();

    el("clock").textContent =
        now.toLocaleTimeString("fr-CA", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        });

    const text = now.toLocaleDateString("fr-CA", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    });

    el("date").textContent =
        text[0].toUpperCase() + text.slice(1);
}

updateClock();
setInterval(updateClock, 1000);

/* RANDONNEE */

let state = "ready";
let segmentStart = 0;
let elapsedStored = 0;
let watchId = null;
let lastPosition = null;

let totalDistance = 0;
let currentSpeed = 0;
let maximumSpeed = 0;
let gpsMessage = "";

const routePoints = [];

function elapsed() {
    return elapsedStored +
        (state === "running" ? Date.now() - segmentStart : 0);
}

function formatDuration(ms) {
    const seconds = Math.floor(Math.max(0, ms) / 1000);
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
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

function formatNumber(value, decimals = 1) {
    return value.toLocaleString("fr-CA", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    });
}

function updateStatistics() {
    const hours = elapsed() / 3600000;
    const average = hours > 0
        ? (totalDistance / 1000) / hours
        : 0;

    el("speed").textContent = formatNumber(currentSpeed);
    el("distance").textContent =
        formatNumber(totalDistance / 1000, 2);
    el("averageSpeed").textContent = formatNumber(average);
    el("maxSpeed").textContent = formatNumber(maximumSpeed);
}

function updateButtons() {
    el("startTrip").disabled = state !== "ready";
    el("pauseTrip").disabled =
        !["running", "paused"].includes(state);
    el("stopTrip").disabled =
        !["running", "paused"].includes(state);

    el("pauseTrip").textContent =
        state === "paused" ? "▶ Reprendre" : "⏸ Pause";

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

/* GPS */

function haversine(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.latitude - a.latitude) * rad;
    const dLon = (b.longitude - a.longitude) * rad;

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

function bearing(a, b) {
    const rad = Math.PI / 180;
    const lat1 = a.latitude * rad;
    const lat2 = b.latitude * rad;
    const dLon = (b.longitude - a.longitude) * rad;

    const y = Math.sin(dLon) * Math.cos(lat2);
    const x =
        Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function showHeading(deg) {
    if (!Number.isFinite(deg)) return;

    const names = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];

    el("direction").textContent =
        names[Math.round(deg / 45) % 8];
    el("degrees").textContent = Math.round(deg) + "°";

    document.querySelector(".needle").style.transform =
        `translateX(-50%) rotate(${deg}deg)`;
}

/* CARTE */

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
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }
    ).addTo(map);

    routeLine = L.polyline([], {
        color: "#00c8ff",
        weight: 5,
        opacity: 0.95
    }).addTo(map);

    locationMarker = L.circleMarker(QUEBEC, {
        radius: 8,
        color: "#ffffff",
        weight: 3,
        fillColor: "#008cff",
        fillOpacity: 1
    });

    map.on("dragstart", () => {
        followPosition = false;
    });

    map.on("zoomstart", event => {
        if (event.originalEvent) {
            followPosition = false;
        }
    });
}

function updateMapPosition(coords) {
    if (!map) return;

    const point = [coords.latitude, coords.longitude];

    if (!map.hasLayer(locationMarker)) {
        locationMarker.addTo(map);
    }

    locationMarker.setLatLng(point);

    if (followPosition) {
        map.setView(point, Math.max(map.getZoom(), 15), {
            animate: false
        });
    }
}

function addRoutePoint(coords) {
    const point = [coords.latitude, coords.longitude];
    routePoints.push(point);

    if (routeLine) {
        routeLine.addLatLng(point);
    }
}

el("centerMap").addEventListener("click", () => {
    followPosition = true;

    if (map && locationMarker && map.hasLayer(locationMarker)) {
        map.setView(locationMarker.getLatLng(), 15);
    }
});

/* RECEPTION GPS */

function gpsSuccess(position) {
    if (state !== "running") return;

    const c = position.coords;

    if (!Number.isFinite(c.accuracy) || c.accuracy > 35) {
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

    if (!lastPosition) {
        lastPosition = now;
        addRoutePoint(now);

        if (Number.isFinite(c.heading) && c.heading >= 0) {
            showHeading(c.heading);
        }

        updateButtons();
        return;
    }

    const meters = haversine(lastPosition, now);
    const seconds =
        (now.timestamp - lastPosition.timestamp) / 1000;

    if (seconds <= 0) return;

    if (seconds > 30) {
        lastPosition = now;
        currentSpeed = 0;
        addRoutePoint(now);
        updateStatistics();
        updateButtons();
        return;
    }

    const calculatedSpeed = meters / seconds * 3.6;

    if (calculatedSpeed > 60) {
        gpsMessage = "GPS : déplacement incohérent";
        updateButtons();
        return;
    }

    const sensorSpeed =
        Number.isFinite(c.speed) && c.speed >= 0
            ? c.speed * 3.6
            : null;

    if (meters >= 5) {
        totalDistance += meters;

        currentSpeed =
            sensorSpeed !== null && sensorSpeed <= 60
                ? sensorSpeed
                : calculatedSpeed;

        maximumSpeed =
            Math.max(maximumSpeed, currentSpeed);

        const heading =
            Number.isFinite(c.heading) && c.heading >= 0
                ? c.heading
                : bearing(lastPosition, now);

        showHeading(heading);
        addRoutePoint(now);
        lastPosition = now;
    } else {
        currentSpeed =
            sensorSpeed !== null && sensorSpeed <= 60
                ? sensorSpeed
                : 0;

        if (seconds >= 5) {
            lastPosition = now;
        }
    }

    updateStatistics();
    updateButtons();
}

function gpsError(error) {
    if (state !== "running") return;

    const messages = {
        1: "GPS : autorisation refusée",
        2: "GPS : position indisponible",
        3: "GPS : délai dépassé"
    };

    gpsMessage = messages[error.code] || "GPS : erreur";
    updateButtons();
}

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

    watchId = navigator.geolocation.watchPosition(
        gpsSuccess,
        gpsError,
        {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 15000
        }
    );
}

/* COMMANDES RANDONNEE */

el("startTrip").addEventListener("click", () => {
    if (state !== "ready") return;

    segmentStart = Date.now();
    state = "running";
    startGPS();
    updateButtons();
});

el("pauseTrip").addEventListener("click", () => {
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
});

el("stopTrip").addEventListener("click", () => {
    if (!["running", "paused"].includes(state)) return;

    elapsedStored = elapsed();
    state = "finished";
    currentSpeed = 0;
    stopGPS();
    updateDuration();
    updateButtons();
});

el("resetTrip").addEventListener("click", () => {
    if (!confirm(
        "Préparer un nouveau trajet et remettre les statistiques à zéro ?"
    )) return;

    stopGPS();

    state = "ready";
    segmentStart = 0;
    elapsedStored = 0;
    totalDistance = 0;
    currentSpeed = 0;
    maximumSpeed = 0;
    lastPosition = null;
    gpsMessage = "";

    routePoints.length = 0;

    if (routeLine) {
        routeLine.setLatLngs([]);
    }

    if (locationMarker && map && map.hasLayer(locationMarker)) {
        map.removeLayer(locationMarker);
    }

    el("direction").textContent = "--";
    el("degrees").textContent = "--°";

    document.querySelector(".needle").style.transform =
        "translateX(-50%) rotate(0deg)";

    updateDuration();
    updateButtons();
});

updateDuration();
updateButtons();

/* METEO */

const WEATHER_URL =
    "https://api.open-meteo.com/v1/forecast" +
    "?latitude=46.8139" +
    "&longitude=-71.2080" +
    "&current=temperature_2m,apparent_temperature,wind_speed_10m,weather_code" +
    "&hourly=temperature_2m,precipitation_probability,weather_code" +
    "&timezone=America%2FToronto" +
    "&forecast_days=2";

function weatherIcon(code) {
    if (code === 0) return "☀️";
    if ([1, 2].includes(code)) return "🌤️";
    if (code === 3) return "☁️";
    if ([45, 48].includes(code)) return "🌫️";
    if ([51, 53, 55, 56, 57].includes(code)) return "🌦️";
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code))
        return "🌧️";
    if ([71, 73, 75, 77, 85, 86].includes(code))
        return "🌨️";
    if ([95, 96, 99].includes(code)) return "⛈️";
    return "🌤️";
}

function roundUnit(value, unit) {
    return Number.isFinite(value)
        ? `${Math.round(value)}${unit}`
        : `--${unit}`;
}

function rainClass(value) {
    if (value <= 20) return "rain-low";
    if (value <= 50) return "rain-mid";
    return "rain-high";
}

function renderForecast(hourly, currentTime) {
    const grid = el("forecast");
    grid.replaceChildren();

    const startIndex = hourly.time.findIndex(
        t => t > currentTime.slice(0, 13) + ":59"
    );

    if (startIndex < 0) {
        throw Error("Prévisions indisponibles");
    }

    for (
        let i = startIndex;
        i < Math.min(startIndex + 5, hourly.time.length);
        i++
    ) {
        const item = document.createElement("div");
        item.className = "hour";

        const hour = hourly.time[i].slice(11, 13);
        const temp = hourly.temperature_2m[i];
        const rain = hourly.precipitation_probability[i];
        const code = hourly.weather_code[i];

        item.innerHTML = `
            <span class="hour-time">${hour} h</span>
            <span class="hour-icon">${weatherIcon(code)}</span>
            <span class="hour-temp">${roundUnit(temp, "°")}</span>
            <span class="hour-rain ${rainClass(rain ?? 0)}">
                💧 ${roundUnit(rain, "%")}
            </span>
        `;

        grid.append(item);
    }
}

async function updateWeather() {
    try {
        const response = await fetch(WEATHER_URL, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw Error("HTTP " + response.status);
        }

        const data = await response.json();
        const current = data.current;
        const hourly = data.hourly;

        if (!current || !hourly) {
            throw Error("Données météo incomplètes");
        }

        el("temperature").textContent =
            roundUnit(current.temperature_2m, "°C");
        el("feelsLike").textContent =
            roundUnit(current.apparent_temperature, "°C");
        el("windSpeed").textContent =
            roundUnit(current.wind_speed_10m, " km/h");
        el("weatherIcon").textContent =
            weatherIcon(current.weather_code);

        const currentIndex = hourly.time.findIndex(
            t => t.slice(0, 13) ===
                 current.time.slice(0, 13)
        );

        el("rainChance").textContent =
            roundUnit(
                hourly.precipitation_probability[currentIndex],
                "%"
            );

        renderForecast(hourly, current.time);

        el("weatherStatus").textContent =
            "Prévisions mises à jour";
    } catch (error) {
        el("weatherStatus").textContent =
            "Météo indisponible";
        console.warn("Météo :", error);
    }
}

updateWeather();
setInterval(updateWeather, 15 * 60 * 1000);

/* RADIO */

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

function updateRadioDisplay() {
    stationButtons.forEach((button, i) => {
        button.classList.toggle("active", i === selectedStation);
    });

    el("stationName").textContent =
        stations[selectedStation].name;
    el("playPause").textContent =
        radioPlaying ? "❚❚" : "▶";
    el("playPause").disabled = radioLoading;
    el("playPause").setAttribute(
        "aria-label",
        radioPlaying ? "Pause" : "Lecture"
    );
}

function stopRadio() {
    playRequest++;
    radio.pause();
    radioPlaying = false;
    radioLoading = false;
    radio.removeAttribute("src");
    radio.load();
    updateRadioDisplay();
}

async function playRadio() {
    const station = stations[selectedStation];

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

        if (request !== playRequest) return;

        radioPlaying = true;
        radioLoading = false;
        el("radioStatus").textContent =
            "Lecture en direct";
        updateRadioDisplay();
    } catch (error) {
        if (request !== playRequest) return;

        radioPlaying = false;
        radioLoading = false;
        el("radioStatus").textContent =
            "Lecture impossible : vérifier le flux";
        console.warn("Radio :", error);
        updateRadioDisplay();
    }
}

function selectStation(index) {
    if (!stations[index]) return;

    const wasPlaying = radioPlaying || radioLoading;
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

stationButtons.forEach((button, i) => {
    button.addEventListener("click", () => selectStation(i));
});

el("playPause").addEventListener("click", () => {
    const station = stations[selectedStation];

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
});

radio.addEventListener("playing", () => {
    radioPlaying = true;
    radioLoading = false;
    el("radioStatus").textContent = "Lecture en direct";
    updateRadioDisplay();
});

radio.addEventListener("waiting", () => {
    if (radioPlaying) {
        el("radioStatus").textContent =
            "Mise en mémoire tampon...";
    }
});

radio.addEventListener("error", () => {
    if (!radio.getAttribute("src")) return;

    playRequest++;
    radioPlaying = false;
    radioLoading = false;
    el("radioStatus").textContent = "Flux indisponible";
    updateRadioDisplay();
});

radio.src = stations[0].url;
el("radioStatus").textContent = "Prêt pour la lecture";
updateRadioDisplay();

/* NAVIGATION */

let currentPage = 1;

function showPage(number) {
    if (number !== 1 && number !== 2) return;

    currentPage = number;

    el("page1").classList.toggle("active", number === 1);
    el("page2").classList.toggle("active", number === 2);
    el("dot1").classList.toggle("active", number === 1);
    el("dot2").classList.toggle("active", number === 2);

    if (number === 1) {
        el("dot1").setAttribute("aria-current", "page");
        el("dot2").removeAttribute("aria-current");
    } else {
        el("dot2").setAttribute("aria-current", "page");
        el("dot1").removeAttribute("aria-current");
    }

    el("previousPage").disabled = number === 1;
    el("nextPage").disabled = number === 2;

    if (number === 2 && map) {
        setTimeout(() => map.invalidateSize(), 100);
    }
}

el("previousPage").addEventListener("click", () => showPage(1));
el("nextPage").addEventListener("click", () => showPage(2));
el("dot1").addEventListener("click", () => showPage(1));
el("dot2").addEventListener("click", () => showPage(2));

/* GLISSEMENT HORIZONTAL */

let touchStartX = 0;
let touchStartY = 0;
let swipeAllowed = false;

document.addEventListener("touchstart", event => {
    if (event.target.closest("#map, #centerMap")) {
        swipeAllowed = false;
        return;
    }

    swipeAllowed = true;
    touchStartX = event.changedTouches[0].screenX;
    touchStartY = event.changedTouches[0].screenY;
}, { passive: true });

document.addEventListener("touchend", event => {
    if (!swipeAllowed) return;
    swipeAllowed = false;

    const deltaX =
        event.changedTouches[0].screenX - touchStartX;
    const deltaY =
        event.changedTouches[0].screenY - touchStartY;

    if (
        Math.abs(deltaX) < 80 ||
        Math.abs(deltaX) < Math.abs(deltaY) * 1.5
    ) return;

    showPage(deltaX < 0 ? 2 : 1);
}, { passive: true });

/* INITIALISATION */

initializeMap();
showPage(1);
updateStatistics();

/* FIN TABLEAU DE BORD VELEC 2.6 */