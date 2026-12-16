// A smaller copy of an uploaded photo, made by the server: 240 for thumbnails,
// 800 for cards, 1600 for large pictures. Other addresses are left as they are.
export const photo = (url, width) =>
  url?.includes("/uploads/") && !url.includes("?") ? `${url}?w=${width}` : url;
