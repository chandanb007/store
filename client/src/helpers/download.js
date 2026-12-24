// Files come as a blob, and so do the errors: a blob of JSON.
const messageOf = async (error) => {
  try {
    return JSON.parse(await error.response.data.text()).message;
  } catch {
    return null;
  }
};

/** Saves the file a request returns. Fails with a message that can be shown. */
export const saveDownload = async (request, fallbackName) => {
  let response;
  try {
    response = await request();
  } catch (error) {
    throw new Error((await messageOf(error)) || "The file couldn't be downloaded. Please try again.");
  }
  const name = /filename="([^"]+)"/.exec(response.headers["content-disposition"] ?? "")?.[1];
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = name ?? fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
