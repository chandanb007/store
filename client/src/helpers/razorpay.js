const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let loading = null;

/** Loads Razorpay's payment window, only when someone pays. */
export const loadRazorpay = () => {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => resolve(window.Razorpay);
    script.onerror = () => {
      loading = null; // so that trying again loads it again
      script.remove();
      reject(new Error("The payment window couldn't be loaded. Check your connection or ad blocker and try again."));
    };
    document.head.append(script);
  });
  return loading;
};
