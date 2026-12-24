const buildMediaUrl = (path) => {
  if (!path) return null;
  // With or without a slash at the end of APP_URL.
  return `${(process.env.APP_URL ?? "").replace(/\/+$/, "")}/${path.replace(/\\/g, "/").replace(/^\/+/, "")}`;
}; 

module.exports = {
  buildMediaUrl,
};
