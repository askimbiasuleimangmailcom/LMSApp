require('dotenv').config();
const { registerC2BUrls } = require('../services/mpesaService');

registerC2BUrls()
  .then((response) => {
    console.log(response.ResponseDescription || 'M-PESA C2B callbacks registered');
  })
  .catch((error) => {
    console.error(`Unable to register M-PESA C2B callbacks: ${error.message}`);
    process.exitCode = 1;
  });
