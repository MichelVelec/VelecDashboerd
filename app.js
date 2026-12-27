/* ==========================================
   VELEC DASHBOARD
   VERSION 2.1
   GPS REEL - IPHONE 13 PRO
========================================== */

"use strict";

/* ==========================================
   ELEMENTS HTML
========================================== */

const clockDisplay =
    document.getElementById("clock");

const dateDisplay =
    document.getElementById("date");

const durationDisplay =
    document.getElementById("duration");

const distanceDisplay =
    document.getElementById("distance");

const speedDisplay =
    document.getElementById("speed");

const directionDisplay =
    document.getElementById("direction");

const degreesDisplay =
    document.getElementById("degrees");

const compassNeedle =
    document.querySelector(".needle");

const startButton =
    document.getElementById("startTrip");

const pauseButton =
    document.getElementById("pauseTrip");

const stopButton =
    document.getElementById("stopTrip");

const resetButton =
    document.getElementById("resetTrip");

const tripStatus =
    document.getElementById("tripStatus");


/* ==========================================
   HORLOGE ET DATE
========================================== */

function updateClock() {

    const now = new Date();

    clockDisplay.textContent =
        now.toLocaleTimeString("fr-CA", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        });

    const date =
        now.toLocaleDateString("fr-CA", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        });

    dateDisplay.textContent =
        date.charAt(0).toUpperCase() +
        date.slice(1);
}

updateClock();

setInterval(updateClock, 1000);


/* ==========================================
   VARIABLES RANDONNEE
========================================== */

let tripState = "ready";

let tripStartTime = null;

let elapsedBeforePause = 0;

let tripDistance = 0;

let currentSpeed = 0;

let currentHeading = null;

let gpsWatchId = null;

let lastPosition = null;

let gpsMessage = "";


/* ==========================================
   PARAMETRES GPS
========================================== */

/*
   Precision maximale acceptee : 35 m

   Vitesse maximale acceptee : 60 km/h

   Distance minimale entre deux positions : 5 m

   Ces valeurs sont des filtres de depart.
   Nous les ajusterons apres les essais.
*/

const MAX_ACCURACY = 35;

const MAX_SPEED = 60;

const MIN_DISTANCE = 5;


/* ==========================================
   CHRONOMETRE
========================================== */

function getElapsedTime() {

    if (tripState === "running") {

        return elapsedBeforePause +
            (Date.now() - tripStartTime);
    }

    return elapsedBeforePause;
}


function updateDuration() {

    const elapsed =
        Math.max(0, getElapsedTime());

    const totalSeconds =
        Math.floor(elapsed / 1000);

    const hours =
        Math.floor(totalSeconds / 3600);

    const minutes =
        Math.floor((totalSeconds % 3600) / 60);

    const seconds =
        totalSeconds % 60;

    durationDisplay.textContent =
        String(hours).padStart(2, "0") + ":" +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0");
}

updateDuration();

setInterval(updateDuration, 1000);


/* ==========================================
   AFFICHAGE DISTANCE ET VITESSE
========================================== */

function updateTripDisplay() {

    distanceDisplay.textContent =
        tripDistance
            .toFixed(1)
            .replace(".", ",") + " km";

    speedDisplay.textContent =
        currentSpeed
            .toFixed(1)
            .replace(".", ",");
}

updateTripDisplay();


/* ==========================================
   CALCUL DISTANCE GPS
   FORMULE HAVERSINE
========================================== */

function calculateDistance(lat1, lon1, lat2, lon2) {

    const R = 6371000;

    const toRadians =
        degrees => degrees * Math.PI / 180;

    const dLat =
        toRadians(lat2 - lat1);

    const dLon =
        toRadians(lon2 - lon1);

    const a =
        Math.sin(dLat / 2) ** 2 +

        Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *

        Math.sin(dLon / 2) ** 2;

    const c =
        2 * Math.atan2(
            Math.sqrt(a),
            Math.sqrt(1 - a)
        );

    return R * c;
}


/* ==========================================
   CALCUL DIRECTION GPS
========================================== */

function calculateHeading(lat1, lon1, lat2, lon2) {

    const toRadians =
        degrees => degrees * Math.PI / 180;

    const lat1Rad = toRadians(lat1);
    const lat2Rad = toRadians(lat2);

    const dLon =
        toRadians(lon2 - lon1);

    const y =
        Math.sin(dLon) *
        Math.cos(lat2Rad);

    const x =
        Math.cos(lat1Rad) *
        Math.sin(lat2Rad) -

        Math.sin(lat1Rad) *
        Math.cos(lat2Rad) *
        Math.cos(dLon);

    const heading =
        Math.atan2(y, x) * 180 / Math.PI;

    return (heading + 360) % 360;
}


/* ==========================================
   POINTS CARDINAUX
========================================== */

function getCardinalDirection(degrees) {

    const directions = [
        "N", "NE", "E", "SE",
        "S", "SO", "O", "NO"
    ];

    const index =
        Math.round(degrees / 45) % 8;

    return directions[index];
}


/* ==========================================
   MISE A JOUR BOUSSOLE
========================================== */

function updateCompass(heading) {

    if (!Number.isFinite(heading)) {
        return;
    }

    currentHeading = heading;

    directionDisplay.textContent =
        getCardinalDirection(heading);

    degreesDisplay.textContent =
        Math.round(heading) + "°";

    /*
       L'aiguille CSS pointe initialement
       a 45 degres.

       On compense cet angle pour afficher
       le cap GPS reel.
    */

    compassNeedle.style.transform =
        "translateX(-50%) rotate(" +
        (heading - 45) +
        "deg)";
}


/* ==========================================
   TRAITEMENT DES POSITIONS GPS
========================================== */

function handleGPSPosition(position) {

    if (tripState !== "running") {
        return;
    }

    const coords = position.coords;

    const accuracy = coords.accuracy;

    if (
        !Number.isFinite(accuracy) ||
        accuracy > MAX_ACCURACY
    ) {

        gpsMessage = "GPS : précision insuffisante";

        updateTripButtons();

        return;
    }

    const currentPosition = {

        latitude: coords.latitude,

        longitude: coords.longitude,

        timestamp: position.timestamp
    };

    gpsMessage = "";

    if (lastPosition === null) {

        lastPosition = currentPosition;

        updateTripButtons();

        return;
    }

    const distanceMeters =
        calculateDistance(
            lastPosition.latitude,
            lastPosition.longitude,
            currentPosition.latitude,
            currentPosition.longitude
        );

    const elapsedSeconds =
        (currentPosition.timestamp -
         lastPosition.timestamp) / 1000;

    if (elapsedSeconds <= 0) {
        return;
    }

    /*
       Ignore les variations trop petites
       pour limiter les mouvements GPS
       lorsque le velo est immobile.
    */

    if (distanceMeters < MIN_DISTANCE) {

        if (
            coords.speed !== null &&
            Number.isFinite(coords.speed)
        ) {

            currentSpeed =
                Math.min(
                    Math.max(coords.speed * 3.6, 0),
                    MAX_SPEED
                );

            updateTripDisplay();
        }

        return;
    }

    const calculatedSpeed =
        (distanceMeters / elapsedSeconds) * 3.6;

    /*
       Rejette les sauts GPS manifestement
       incompatibles avec une randonnée.
    */

    if (calculatedSpeed > MAX_SPEED) {

        lastPosition = currentPosition;

        return;
    }

    /*
       Distance totale en kilometres.
    */

    tripDistance += distanceMeters / 1000;

    /*
       Utilise la vitesse GPS native
       lorsqu'elle est disponible.
    */

    if (
        coords.speed !== null &&
        Number.isFinite(coords.speed) &&
        coords.speed >= 0
    ) {

        currentSpeed = coords.speed * 3.6;

    } else {

        currentSpeed = calculatedSpeed;
    }

    currentSpeed =
        Math.min(currentSpeed, MAX_SPEED);

    /*
       Direction du deplacement.
    */

    let heading = null;

    if (
        coords.heading !== null &&
        Number.isFinite(coords.heading) &&
        coords.heading >= 0
    ) {

        heading = coords.heading;

    } else {

        heading = calculateHeading(
            lastPosition.latitude,
            lastPosition.longitude,
            currentPosition.latitude,
            currentPosition.longitude
        );
    }

    updateCompass(heading);

    lastPosition = currentPosition;

    updateTripDisplay();

    updateTripButtons();
}


/* ==========================================
   ERREURS GPS
========================================== */

function handleGPSError(error) {

    if (tripState !== "running") {
        return;
    }

    switch (error.code) {

        case 1:
            gpsMessage = "GPS : autorisation refusée";
            break;

        case 2:
            gpsMessage = "GPS : position indisponible";
            break;

        case 3:
            gpsMessage = "GPS : délai dépassé";
            break;

        default:
            gpsMessage = "GPS : erreur inconnue";
    }

    updateTripButtons();
}


/* ==========================================
   DEMARRER GPS
========================================== */

function startGPS() {

    if (!navigator.geolocation) {

        gpsMessage = "GPS non disponible";

        updateTripButtons();

        return;
    }

    stopGPS();

    lastPosition = null;

    gpsMessage = "Recherche GPS...";

    updateTripButtons();

    gpsWatchId =
        navigator.geolocation.watchPosition(

            handleGPSPosition,

            handleGPSError,

            {
                enableHighAccuracy: true,

                maximumAge: 0,

                timeout: 15000
            }
        );
}


/* ==========================================
   ARRETER GPS
========================================== */

function stopGPS() {

    if (gpsWatchId !== null) {

        navigator.geolocation.clearWatch(
            gpsWatchId
        );

        gpsWatchId = null;
    }
}


/* ==========================================
   MISE A JOUR DES BOUTONS
========================================== */

function updateTripButtons() {

    startButton.disabled =
        tripState !== "ready";

    pauseButton.disabled =
        tripState !== "running" &&
        tripState !== "paused";

    stopButton.disabled =
        tripState !== "running" &&
        tripState !== "paused";

    if (tripState === "ready") {

        tripStatus.textContent = "Prêt à partir";

        pauseButton.textContent = "⏸ Pause";
    }

    if (tripState === "running") {

        tripStatus.textContent =
            gpsMessage || "Trajet en cours";

        pauseButton.textContent = "⏸ Pause";
    }

    if (tripState === "paused") {

        tripStatus.textContent = "Trajet en pause";

        pauseButton.textContent = "▶ Reprendre";
    }

    if (tripState === "finished") {

        tripStatus.textContent = "Trajet terminé";

        pauseButton.textContent = "⏸ Pause";
    }
}

updateTripButtons();


/* ==========================================
   DEMARRER RANDONNEE
========================================== */

startButton.addEventListener("click", function() {

    if (tripState !== "ready") {
        return;
    }

    tripStartTime = Date.now();

    tripState = "running";

    updateTripButtons();

    startGPS();
});


/* ==========================================
   PAUSE / REPRENDRE
========================================== */

pauseButton.addEventListener("click", function() {

    if (tripState === "running") {

        elapsedBeforePause = getElapsedTime();

        tripState = "paused";

        stopGPS();

        lastPosition = null;

        currentSpeed = 0;

        updateTripDisplay();

    } else if (tripState === "paused") {

        tripStartTime = Date.now();

        tripState = "running";

        startGPS();
    }

    updateDuration();

    updateTripButtons();
});


/* ==========================================
   TERMINER RANDONNEE
========================================== */

stopButton.addEventListener("click", function() {

    if (
        tripState !== "running" &&
        tripState !== "paused"
    ) {
        return;
    }

    elapsedBeforePause = getElapsedTime();

    tripState = "finished";

    stopGPS();

    currentSpeed = 0;

    updateDuration();

    updateTripDisplay();

    updateTripButtons();
});


/* ==========================================
   NOUVEAU TRAJET
========================================== */

resetButton.addEventListener("click", function() {

    const confirmation = confirm(
        "Voulez-vous commencer un nouveau trajet ?"
    );

    if (!confirmation) {
        return;
    }

    stopGPS();

    tripState = "ready";

    tripStartTime = null;

    elapsedBeforePause = 0;

    tripDistance = 0;

    currentSpeed = 0;

    currentHeading = null;

    lastPosition = null;

    gpsMessage = "";

    directionDisplay.textContent = "--";

    degreesDisplay.textContent = "--°";

    compassNeedle.style.transform =
        "translateX(-50%) rotate(0deg)";

    updateDuration();

    updateTripDisplay();

    updateTripButtons();
});


/* ==========================================
   STATIONS DE RADIO
   SELECTION VISUELLE
========================================== */

const stations = [

    "CHOI Radio X 98,1 FM",

    "ÉNERGIE 98,9 FM",

    "Rouge FM 107,5",

    "FM93",

    "WKND 91,9 FM"
];

const stationButtons =
    document.querySelectorAll(".station");

let selectedStation = 0;

stationButtons.forEach(function(button, index) {

    button.addEventListener("click", function() {

        selectedStation = index;

        stationButtons.forEach(function(btn) {

            btn.classList.remove("active");
        });

        button.classList.add("active");

        document.getElementById("stationName")
            .textContent = stations[index];
    });
});

stationButtons[0].classList.add("active");


/* ==========================================
   RADIO - SIMULATION
========================================== */

let isPlaying = false;

const playPauseButton =
    document.getElementById("playPause");

playPauseButton.addEventListener("click", function() {

    isPlaying = !isPlaying;

    playPauseButton.textContent =
        isPlaying ? "❚❚" : "▶";
});
