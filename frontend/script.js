const API_URL = '/api/ocr';

const ocrForm = document.getElementById('ocrForm');
const noteImageInput = document.getElementById('noteImage');
const submitButton = document.getElementById('submitButton');
const fileInfo = document.getElementById('fileInfo');
const statusMessage = document.getElementById('statusMessage');
const ocrResult = document.getElementById('ocrResult');
const copyButton = document.getElementById('copyButton');
const downloadButton = document.getElementById('downloadButton');

function setStatus(message, type) {
  statusMessage.textContent = message;
  statusMessage.className = 'status-message';

  if (type) {
    statusMessage.classList.add(type);
  }
}

function setLoading(isLoading) {
  submitButton.disabled = isLoading;
  submitButton.textContent = isLoading
    ? 'Obrada je u toku...'
    : 'Pokreni OCR obradu';
}

function updateResultActions() {
  const hasText = ocrResult.value.trim().length > 0;

  copyButton.disabled = !hasText;
  downloadButton.disabled = !hasText;
}

noteImageInput.addEventListener('change', function () {
  const file = noteImageInput.files[0];

  if (!file) {
    fileInfo.textContent = 'Nije izabran nijedan fajl.';
    return;
  }

  fileInfo.textContent = `Izabrani fajl: ${file.name} (${Math.round(file.size / 1024)} KB)`;
});

ocrForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  const file = noteImageInput.files[0];

  if (!file) {
    setStatus('Morate izabrati sliku pre pokretanja OCR obrade.', 'error');
    return;
  }

  const allowedTypes = ['image/jpeg', 'image/png'];

  if (!allowedTypes.includes(file.type)) {
    setStatus('Dozvoljeni su samo JPG, JPEG i PNG fajlovi.', 'error');
    return;
  }

  const formData = new FormData();
  formData.append('noteImage', file);

  try {
    setLoading(true);
    setStatus(
      'Slika je poslata na OCR obradu. Sačekajte rezultat...',
      'loading',
    );

    ocrResult.value = '';
    updateResultActions();

    const response = await fetch(API_URL, {
      method: 'POST',
      body: formData,
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Došlo je do greške pri OCR obradi.');
    }

    ocrResult.value = data.text || '';

    if (ocrResult.value.trim()) {
      setStatus('Tekst je uspešno prepoznat i prikazan u nastavku.', 'success');
    } else {
      setStatus('OCR obrada je završena, ali tekst nije pronađen.', 'error');
    }

    updateResultActions();
  } catch (error) {
    setStatus(error.message, 'error');
    updateResultActions();
  } finally {
    setLoading(false);
  }
});

copyButton.addEventListener('click', async function () {
  const text = ocrResult.value.trim();

  if (!text) {
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    setStatus('Tekst je kopiran u clipboard.', 'success');
  } catch (error) {
    setStatus(
      'Kopiranje nije uspelo. Tekst možete ručno označiti i kopirati.',
      'error',
    );
  }
});

downloadButton.addEventListener('click', function () {
  const text = ocrResult.value.trim();

  if (!text) {
    return;
  }

  const blob = new Blob([text], {
    type: 'text/plain;charset=utf-8',
  });

  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = downloadUrl;
  link.download = 'digitalizovane-beleske.txt';
  document.body.appendChild(link);
  link.click();

  document.body.removeChild(link);
  URL.revokeObjectURL(downloadUrl);

  setStatus('Tekst je preuzet kao .txt fajl.', 'success');
});

setStatus('Status obrade će biti prikazan ovde.', '');
updateResultActions();
