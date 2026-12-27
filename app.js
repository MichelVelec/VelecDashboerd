/* ==========================================
   VELEC DASHBOARD
   Version 1.4
   Gestion complète des trajets
========================================== */


/* ==========================================
   HORLOGE ET DATE
========================================== */

function updateClock() {

    const now = new Date();

    const time = now.toLocaleTimeString(
        "fr-CA",
        {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        }
    );

    const date = now.toLocaleDateString(
        "fr-CA",
        {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    );

    document.getElementById("clock").textContent = time;

    document.getElementById("date").textContent =
        date.charAt(0).toUpperCase() + date.slice(1);

}

updateClock();

setInterval(updateClock, 1000);


/* ==========================================
   VARIABLES DU TRAJET
========================================== */

let tripState = "ready";

let tripStartTime = null;

let elapsedBeforePause = 0;

let tripDistance = 0;

let currentSpeed = 0;


/* ==========================================
   ÉLÉMENTS HTML
========================================== */

const durationDisplay =
    document.getElementById("duration");

const distanceDisplay =
    document.getElementById("distance");

const speedDisplay =
    document.getElementById("speed");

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
   CHRONOMÈTRE
========================================== */

function getElapsedTime() {

    if (tripState === "running") {

        return elapsedBeforePause +
            (Date.now() - tripStartTime);

    }

    return elapsedBeforePause;

}


function updateDuration() {

    const elapsed = getElapsedTime();

    const totalSeconds =
        Math.floor(elapsed / 1000);

    const hours =
        Math.floor(totalSeconds / 3600);

    const minutes =
        Math.floor((totalSeconds % 3600) / 60);

    const seconds =
        totalSeconds % 60;

    const formattedTime =
        String(hours).padStart(2, "0") + ":" +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0");

    durationDisplay.textContent = formattedTime;

}

setInterval(updateDuration, 1000);

updateDuration();


/* ==========================================
   AFFICHAGE DISTANCE ET VITESSE
========================================== */

function updateTripDisplay() {

    distanceDisplay.textContent =
        tripDistance.toFixed(1).replace(".", ",") + " km";

    speedDisplay.textContent =
        currentSpeed.toFixed(1).replace(".", ",");

}

updateTripDisplay();


/* ==========================================
   MISE À JOUR DES BOUTONS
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

        tripStatus.textContent = "Trajet en cours";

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
   DÉMARRER
========================================== */

startButton.addEventListener("click", function() {

    if (tripState !== "ready") {
        return;
    }

    tripStartTime = Date.now();

    tripState = "running";

    updateTripButtons();

});


/* ==========================================
   PAUSE / REPRENDRE
========================================== */

pauseButton.addEventListener("click", function() {

    if (tripState === "running") {

        elapsedBeforePause = getElapsedTime();

        tripState = "paused";

    }

    else if (tripState === "paused") {

        tripStartTime = Date.now();

        tripState = "running";

    }

    updateDuration();

    updateTripButtons();

});


/* ==========================================
   TERMINER
========================================== */

stopButton.addEventListener("click", function() {

    if (tripState !== "running" &&
        tripState !== "paused") {
        return;
    }

    elapsedBeforePause = getElapsedTime();

    tripState = "finished";

    updateDuration();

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

    tripState = "ready";

    tripStartTime = null;

    elapsedBeforePause = 0;

    tripDistance = 0;

    currentSpeed = 0;

    updateDuration();

    updateTripDisplay();

    updateTripButtons();

});


/* ==========================================
   STATIONS DE RADIO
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
   LECTURE / PAUSE RADIO
   SIMULATION
========================================== */

let isPlaying = false;

const playPauseButton =
    document.getElementById("playPause");

playPauseButton.addEventListener("click", function() {

    isPlaying = !isPlaying;

    if (isPlaying) {

        playPauseButton.textContent = "❚❚";

    } else {

        playPauseButton.textContent = "▶";

    }

});