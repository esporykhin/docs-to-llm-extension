const fields = {
  targetLanguage: document.querySelector("#targetLanguage"),
  includeSourceUrl: document.querySelector("#includeSourceUrl"),
  saveButton: document.querySelector("#saveButton"),
  status: document.querySelector("#status")
};

init().catch((error) => {
  setStatus(error.message, true);
});

async function init() {
  const response = await chrome.runtime.sendMessage({ type: "get-settings" });
  if (!response?.ok) {
    throw new Error(response?.error || "Failed to load settings");
  }

  const settings = response.settings;
  fields.targetLanguage.value = settings.targetLanguage;
  fields.includeSourceUrl.checked = Boolean(settings.includeSourceUrl);

  fields.saveButton.addEventListener("click", saveSettings);
}

async function saveSettings() {
  const payload = {
    targetLanguage: fields.targetLanguage.value,
    includeSourceUrl: fields.includeSourceUrl.checked
  };

  const response = await chrome.runtime.sendMessage({ type: "save-settings", payload });
  if (!response?.ok) {
    setStatus(response?.error || "Failed to save settings", true);
    return;
  }

  setStatus("Settings saved.");
}

function setStatus(message, isError = false) {
  fields.status.textContent = message;
  fields.status.classList.toggle("error", isError);
}
