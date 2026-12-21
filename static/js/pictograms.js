/**
 * Quick Communication / Pictogram Interactive Controller.
 * Provides instant visual phrase display, optional speech output, and offline caching.
 */
(function () {
  document.addEventListener("DOMContentLoaded", () => {
    const displayBox = document.getElementById("pictogramActiveMessage");
    const displayCategory = document.getElementById("pictogramActiveCategory");
    const repeatBtn = document.getElementById("pictogramRepeatBtn");
    const autoSpeakToggle = document.getElementById("pictogramAutoSpeak");
    const filterButtons = document.querySelectorAll("[data-picto-filter]");
    const pictoCards = document.querySelectorAll("[data-picto-card]");

    const items = [];
    pictoCards.forEach((btn) => {
      items.push({
        id: btn.dataset.pictoId || "",
        label: btn.dataset.label,
        phrase: btn.dataset.phrase,
        category: btn.dataset.categoryKey || btn.dataset.category
      });
    });
    if (items.length) {
      try {
        localStorage.setItem("sv_offline_pictograms", JSON.stringify(items));
      } catch {}
    }

    function updateOfflineStatus() {
      const status = document.getElementById("pictogramActiveCategory");
      if (status && !navigator.onLine) {
        status.textContent = "Offline Pictogram Mode";
      }
    }
    updateOfflineStatus();
    window.addEventListener("online", updateOfflineStatus);
    window.addEventListener("offline", updateOfflineStatus);

    let currentPhrase = "";

    pictoCards.forEach((btn) => {
      btn.addEventListener("click", () => {
        const phrase = btn.dataset.phrase || btn.dataset.label;
        const category = btn.dataset.category || "Quick Communication";
        currentPhrase = phrase;

        if (displayBox) displayBox.textContent = phrase;
        if (displayCategory) displayCategory.textContent = category;
        if (repeatBtn) repeatBtn.disabled = false;

        if (!autoSpeakToggle || autoSpeakToggle.checked) {
          window.SVVoiceAssistant.speak(phrase);
        }

        window.SVStorage.logHistory("pictogram", btn.dataset.label, phrase, 1.0);
      });
    });

    if (repeatBtn) {
      repeatBtn.addEventListener("click", () => {
        if (currentPhrase) {
          window.SVVoiceAssistant.speak(currentPhrase);
        } else {
          window.SVVoiceAssistant.repeat();
        }
      });
    }

    filterButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const filter = btn.dataset.pictoFilter;
        filterButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        pictoCards.forEach((card) => {
          const wrapper = card.closest("[data-picto-col]") || card;
          const cardCat = card.dataset.categoryKey || card.dataset.category;
          const show = filter === "all" || cardCat === filter;
          wrapper.classList.toggle("d-none", !show);
        });
      });
    });
  });
})();
