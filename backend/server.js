const express = require('express');
const multer = require('multer');
const cors = require('cors');
const axios = require('axios');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

dotenv.config();

const app = express();

const PORT = process.env.PORT || 3000;
const AZURE_ENDPOINT = process.env.AZURE_ENDPOINT;
const AZURE_API_KEY = process.env.AZURE_API_KEY;

const API_VERSION = '2024-11-30';
const MODEL_ID = 'prebuilt-read';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

const uploadsDir = path.join(__dirname, 'uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

const allowedMimeTypes = ['image/jpeg', 'image/png'];

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const safeOriginalName = file.originalname.replace(/\s+/g, '_');
    cb(null, `${Date.now()}-${safeOriginalName}`);
  },
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: function (req, file, cb) {
    if (allowedMimeTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Dozvoljeni su samo JPG, JPEG i PNG fajlovi.'));
    }
  },
});

function getNormalizedEndpoint() {
  if (!AZURE_ENDPOINT) {
    throw new Error('AZURE_ENDPOINT nije podešen u .env fajlu.');
  }

  if (!AZURE_API_KEY) {
    throw new Error('AZURE_API_KEY nije podešen u .env fajlu.');
  }

  return AZURE_ENDPOINT.endsWith('/')
    ? AZURE_ENDPOINT.slice(0, -1)
    : AZURE_ENDPOINT;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function analyzeImageWithAzure(filePath, mimeType) {
  const endpoint = getNormalizedEndpoint();

  const analyzeUrl =
    `${endpoint}/documentintelligence/documentModels/${MODEL_ID}:analyze` +
    `?api-version=${API_VERSION}`;

  const fileBuffer = fs.readFileSync(filePath);

  const analyzeResponse = await axios.post(analyzeUrl, fileBuffer, {
    headers: {
      'Ocp-Apim-Subscription-Key': AZURE_API_KEY,
      'Content-Type': mimeType,
    },
    validateStatus: () => true,
  });

  if (analyzeResponse.status !== 202) {
    throw new Error(
      `Azure analiza nije pokrenuta. Status: ${analyzeResponse.status}. ` +
        `Odgovor: ${JSON.stringify(analyzeResponse.data)}`,
    );
  }

  const operationLocation = analyzeResponse.headers['operation-location'];

  if (!operationLocation) {
    throw new Error('Azure nije vratio Operation-Location header.');
  }

  for (let attempt = 1; attempt <= 30; attempt++) {
    await wait(1000);

    const resultResponse = await axios.get(operationLocation, {
      headers: {
        'Ocp-Apim-Subscription-Key': AZURE_API_KEY,
      },
      validateStatus: () => true,
    });

    if (resultResponse.status >= 400) {
      throw new Error(
        `Greška pri čitanju Azure rezultata. Status: ${resultResponse.status}. ` +
          `Odgovor: ${JSON.stringify(resultResponse.data)}`,
      );
    }

    const resultData = resultResponse.data;

    if (resultData.status === 'succeeded') {
      const extractedText = resultData.analyzeResult?.content?.trim() || '';

      return {
        text: extractedText,
        status: resultData.status,
      };
    }

    if (resultData.status === 'failed') {
      throw new Error(
        `Azure OCR obrada nije uspela: ${JSON.stringify(resultData.error)}`,
      );
    }
  }

  throw new Error('Isteklo je vreme čekanja na Azure OCR rezultat.');
}

app.get('/api/health', function (req, res) {
  res.json({
    success: true,
    message: 'Backend server radi.',
  });
});

app.post('/api/ocr', function (req, res) {
  console.log('Pozvana je /api/ocr ruta iz frontenda ili klijenta.');

  upload.single('noteImage')(req, res, async function (err) {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message,
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Slika nije poslata.',
      });
    }

    console.log('Primljen fajl:', {
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size,
      path: req.file.path,
    });

    try {
      const result = await analyzeImageWithAzure(
        req.file.path,
        req.file.mimetype,
      );

      if (!result.text) {
        return res.json({
          success: false,
          message: 'OCR servis nije pronašao tekst na slici.',
          text: '',
        });
      }

      return res.json({
        success: true,
        message: 'Tekst je uspešno prepoznat.',
        text: result.text,
      });
    } catch (error) {
      console.error('OCR greška:', error.message);

      return res.status(500).json({
        success: false,
        message: error.message || 'Došlo je do greške pri OCR obradi.',
      });
    } finally {
      if (req.file && req.file.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    }
  });
});

app.listen(PORT, function () {
  console.log(`Backend server je pokrenut na http://localhost:${PORT}`);
});
