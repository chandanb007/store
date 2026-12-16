const QRCode = require("qrcode");

const generateQRCode = async (text) => {
  return await QRCode.toDataURL(text, {
    width: 320, // printed at about 1 inch: extra pixels keep it sharp
    margin: 1,
    color: {
      dark: "#000000",
      light: "#FFFFFF",
    },
  });
};
module.exports = {
  generateQRCode,
};
