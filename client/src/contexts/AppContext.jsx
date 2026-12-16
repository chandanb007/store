import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { login as authLogin, register as authRegister, getMe as authGetMe, updateMe as authUpdateMe } from "../services/authService";
import * as categoryService from "../services/categoryService.js";
import * as productService from "../services/productService.js";
import * as publicCategoryService from "../services/public/categoryService.js";
import * as publicCartService from "../services/public/cartService.js";
import * as addressService from "../services/public/addressService.js";
import * as checkoutService from "../services/public/checkoutService.js";
import * as wishlistService from "../services/public/wishlistService.js";
import * as orderService from "../services/public/orderService.js";
import * as adminOrderService from "../services/admin/orderService.js";
import * as settingsService from "../services/settingsService.js";
import { THEME_DEFAULTS, applyTheme, loadFont } from "../utils/theme.js";

const AppContext = createContext(undefined);


// Helper functions for dynamic hex shading
const GUEST_WISHLIST = "guest_wishlist";
const readGuestWishlist = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(GUEST_WISHLIST));
    return Array.isArray(saved) ? saved.filter((item) => item?.variantId) : [];
  } catch {
    return [];
  }
};
const saveGuestWishlist = (items) => localStorage.setItem(GUEST_WISHLIST, JSON.stringify(items));

export const AppProvider = ({ children }) => {
  // Load initial states from localStorage or defaults
  const [products, setProducts] = useState([]);
  const [orderNumber,setOrderNumber] = useState();

  const [gustCart, setGuestCart] = useState(() => {
    const stored = localStorage.getItem("guest_cart");
    return stored ? JSON.parse(stored) : [];
  });
  const [cart, setCart] = useState(() => {
    const stored = localStorage.getItem("user_cart");
    return stored ? JSON.parse(stored) : [];
  });
  // One entry per saved option: { variantId, productId, ... }. Kept on the
  // server when signed in, and in this browser when not.
  const [wishlist, setWishlist] = useState(readGuestWishlist);
  const wishlistQueue = useRef(Promise.resolve());

  const [orders, setOrders] = useState([]);
   const [addresses, setAddresses] = useState(() => {
    const stored = localStorage.getItem("ht_addresses");
     return stored ? JSON.parse(stored) : "";
  });

  const [orderData,setOrderData] = useState([]);

  const [currentUser, setCurrentUser] = useState(() => {
    const stored = localStorage.getItem("ht_current_user");
    // Guests are null. Older builds saved "[]" for guests, so anything
    // without an id is treated as logged out.
    try {
      const user = stored ? JSON.parse(stored) : null;
      return user && !Array.isArray(user) && user.id ? user : null;
    } catch {
      return null;
    }
  });

  // Store appearance: cached copy first (instant paint), then the server's.
  const [themeConfig, setThemeConfig] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("ht_theme_config"));
      return { ...THEME_DEFAULTS, ...(stored && typeof stored === "object" ? stored : {}) };
    } catch {
      return { ...THEME_DEFAULTS };
    }
  });

  // Light/dark: the visitor's own choice if they made one, otherwise the
  // store's default mode ("system" follows the computer's setting).
  const modeFor = (defaultMode) =>
    defaultMode === "light" || defaultMode === "dark"
      ? defaultMode
      : window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const [theme, setTheme] = useState(() => {
    const chosen = localStorage.getItem("ht_theme");
    return chosen === "light" || chosen === "dark" ? chosen : modeFor(themeConfig.defaultMode);
  });

  // Fetch the saved store theme for every visitor.
  useEffect(() => {
    settingsService
      .getTheme()
      .then((response) => {
        const saved = { ...THEME_DEFAULTS, ...response.data.data.theme };
        setThemeConfig(saved);
        const chosen = localStorage.getItem("ht_theme");
        if (chosen !== "light" && chosen !== "dark") setTheme(modeFor(saved.defaultMode));
      })
      .catch(() => {}); // keep the cached theme if the server is unreachable
  }, []);
  const [categories, setCategories] = useState([]);
  useEffect(() => {
    if (currentUser?.role === 'ADMIN') {
      loadProducts();
      loadCategories();
    } else {
      loadPublicCategories();
    }
    if (currentUser) {
      getUserAddresses();
    }
  }, []);
  // `orders` is the admin list, loaded by the order page itself. Shoppers'
  // own orders are loaded by components/OrderHistory.jsx.
  useEffect(() => {
    if (!currentUser) setOrders([]);
  }, [currentUser?.id]);
  const loadProducts = async (filters) => {
    try {
      const response = await productService.getProducts(filters);
      setProducts(response.data.data);
    } catch (error) {
      console.error(error);
    }
  };
  const loadCategories = async (data) => {
    try {
      const response = await categoryService.getCategories(data);
      setCategories(response.data.data);
    } catch (error) {
      console.error(error);
    }
  };
  const loadPublicCategories = async (data) => {
    try {
      const response = await publicCategoryService.getPublicCategories(data);
      setCategories(response.data.data);
    } catch (error) {
      console.error(error);
    }
  };
  const [notifications, setNotifications] = useState([]);

  // Sync theme changes
  useEffect(() => {
    localStorage.setItem("ht_theme_config", JSON.stringify(themeConfig));
  }, [themeConfig]);

  // Load the heading font
  useEffect(() => {
    loadFont(themeConfig?.serifFont);
  }, [themeConfig?.serifFont]);

  // Apply the theme's colours, radius and backgrounds as CSS variables
  useEffect(() => {
    applyTheme(themeConfig);
    if (themeConfig?.logoText) {
      document.title = themeConfig.tagline
        ? `${themeConfig.logoText} — ${themeConfig.tagline}`
        : themeConfig.logoText;
    }
  }, [themeConfig]);

  useEffect(() => {
    localStorage.setItem("user_cart", JSON.stringify(cart));
  },[cart]);
  
  useEffect(() => {
    localStorage.setItem("guest_cart", JSON.stringify(gustCart));
  }, [gustCart]);
  // Signed in: load the saved list. Signed out or session ended: show only
  // what this browser holds, never the last user's list.
  useEffect(() => {
    if (currentUser) loadWishlist().catch(() => {});
    else setWishlist(readGuestWishlist());
  }, [currentUser?.id]);

  useEffect(() => {
    // Older builds kept orders, with addresses, in the browser after sign-out.
    // They also kept sample data and unused copies.
    for (const key of ["orders", "wishlist", "coupons", "users", "categories", "disabled_categories", "products"]) {
      localStorage.removeItem(`ht_${key}`);
    }
  }, []);

  // The saved user is only a cache: on load, ask the server who the token
  // belongs to, so an edited or stale copy (e.g. a changed role) is corrected.
  // An expired token gets a 401, which signs the shopper out (services/api.js).
  useEffect(() => {
    if (!localStorage.getItem("token")) {
      setCurrentUser(null);
      return;
    }
    authGetMe()
      .then((response) => {
        const user = response.data?.data;
        if (user?.id) setCurrentUser(user);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem("ht_current_user", JSON.stringify(currentUser));
  }, [currentUser]);

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  // Notifications
  const addNotification = (type, message) => {
    const id = Math.random().toString(36).substring(2, 9);
    setNotifications((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      removeNotification(id);
    }, 4000);
  };

  const removeNotification = (id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    // Saved only when the visitor picks, so the store default applies until then.
    localStorage.setItem("ht_theme", next);
    setTheme(next);
    addNotification(
      "info",
      `Switched to ${theme === "light" ? "Dark" : "Light"} theme`,
    );
  };

  // Products Management
  const addProduct = async (formState) => {
    try {
      const formData = new FormData();
      formData.append("title", formState.title);
      formData.append("description", formState.description);
      formData.append("categoryId", formState.categoryId);
      formData.append("isEnabled", formState.isEnabled ?? "true");

      formState.images.forEach((file) => {
        formData.append("primaryImages", file);
      });
      formState.variants.forEach((variant, index) => {
        variant.images.forEach((file) => {
          formData.append(`variantImages_${index}`, file);
        });
      });
      formData.append(
        "variants",
        JSON.stringify(
          formState.variants.map((v) => ({
            ...v,
            images: undefined, // remove File objects
          })),
        ),
      );
      const response = await productService.addProduct(formData);
      if (response.status == 201) {
        addNotification("success", response.data.message);
        return true;
      }
    } catch (error) {
      console.log(error);
      addNotification(
        "error",
        error.response?.data?.message || "Something went wrong.",
      );
      return false;
    }
  };

  const updateProduct = async (
    id,
    formState,
    deletedProductMediaIds,
    deletedVariantIds,
    primaryMediaId,
    deletedVariantAttributes
  ) => {
    try {
      const formData = new FormData();
      formData.append("title", formState.title);
      formData.append("description", formState.description);
      formData.append("isEnabled", formState.isEnabled);
      formData.append("categoryId", formState.categoryId);
      formData.append("deletedProductMediaIds", deletedProductMediaIds);
      formData.append("deletedVariantIds", deletedVariantIds);
      formData.append("primaryMediaId", primaryMediaId);
      formData.append("deletedVariantAttributes", deletedVariantAttributes);
      formState.images
        .filter((image) => !image.isExisting)
        .forEach((image) => {
          formData.append("primaryImages", image);
        });
      // Only new files are uploaded; saved images are already on the server.
      formState.variants.forEach((variant, index) => {
        variant.images
          .filter((image) => !image.isExisting)
          .forEach((file) => {
            formData.append(`variantImages_${index}`, file);
          });
      });
      formData.append(
        "variants",
        JSON.stringify(
          formState.variants.map((v) => ({
            ...v,
            images: undefined, // remove File objects
          })),
        ),
      );
      const response = await productService.updateProduct(id, formData);
      if (response.status == 200) {
        addNotification("success", response.data.message);
        return true;
      }
    } catch (error) {
      console.log(error);
      addNotification(
        "error",
        error.response?.data?.message || "Something went wrong.",
      );
      return false;
    }
  };

  const deleteProduct = async (id) => {
    try {
      const response = await productService.deleteProduct(id);
      if (response.status == 200) {
        addNotification("success",response.data.message);
        return true;
      }
    } catch (error) {
      console.log(error);
      addNotification(
        "error",
        error.response?.data?.message || "Something went wrong.",
      );
       return false;
    };
  }
  const restoreProduct = async (id) => {
     try {
      const response = await productService.restoreProduct(id);
      if (response.status == 200) {
        addNotification("success",response.data.message);
        return true;
      }
    } catch (error) {
      console.log(error);
      addNotification(
        "error",
        error.response?.data?.message || "Something went wrong.",
      );
       return false;
    };
  }

 
  // Wishlist. The token, not currentUser, says who is signed in, as these also
  // run in the middle of signing in.
  const loadWishlist = async () => {
    const token = localStorage.getItem("token");
    if (token) {
      const response = await wishlistService.getWishlist();
      if (localStorage.getItem("token") === token) setWishlist(response.data.data);
      return;
    }
    const saved = readGuestWishlist();
    if (!saved.length) {
      setWishlist([]);
      return;
    }
    const response = await wishlistService.getWishlistDetails(saved.map((item) => item.variantId));
    if (localStorage.getItem("token")) return;
    const details = new Map(response.data.data.map((item) => [item.variantId, item]));
    setWishlist(readGuestWishlist().map((item) => ({
      ...item,
      title: item.product?.title,
      available: false,
      ...details.get(item.variantId),
    })));
  };

  // Changes run one after another, so quick taps can't overwrite each other.
  const changeWishlist = (change) => {
    const run = wishlistQueue.current.then(async () => {
      const token = localStorage.getItem("token");
      try {
        const response = await change();
        if (localStorage.getItem("token") === token) setWishlist(response.data.data);
        return true;
      } catch (error) {
        addNotification("error", error.response?.data?.message || "Your wishlist couldn't be updated. Please try again.");
        await loadWishlist().catch(() => {});
        return false;
      }
    });
    wishlistQueue.current = run;
    return run;
  };

  const removeFromWishlist = (...variantIds) => {
    setWishlist((prev) => prev.filter((item) => !variantIds.includes(item.variantId)));
    if (!localStorage.getItem("token")) {
      saveGuestWishlist(readGuestWishlist().filter((item) => !variantIds.includes(item.variantId)));
      return Promise.resolve(true);
    }
    return changeWishlist(async () => {
      let response;
      for (const id of variantIds) response = await wishlistService.removeFromWishlist(id);
      return response;
    });
  };

  // With an option chosen, saves or removes that option. Without one (the heart
  // on a product card), removes every saved option or saves the first in stock.
  const toggleWishlist = async (product, chosen) => {
    const saved = wishlist.filter((item) => (chosen ? item.variantId === chosen.id : item.productId === product.id));
    if (saved.length) {
      if (await removeFromWishlist(...saved.map((item) => item.variantId))) {
        addNotification("info", `${product.title} removed from your wishlist.`);
      }
      return;
    }
    const options = (product.variants ?? []).filter((v) => v.isEnabled !== false);
    const variant = chosen ?? options.find((v) => v.qty > 0) ?? options[0];
    if (!variant) {
      addNotification("error", `${product.title} isn't available right now.`);
      return;
    }
    const entry = { variantId: variant.id, productId: product.id };
    setWishlist((prev) => [entry, ...prev.filter((item) => item.variantId !== variant.id)]);
    if (!localStorage.getItem("token")) {
      saveGuestWishlist([{ ...entry, product, variant }, ...readGuestWishlist().filter((item) => item.variantId !== variant.id)]);
    } else if (!(await changeWishlist(() => wishlistService.addToWishlist([variant.id])))) {
      return;
    }
    addNotification("success", `${product.title} saved to your wishlist.`);
  };

  const moveToCart = async (item) => {
    const variant = { ...item.variant, id: item.variantId, sku: item.sku, price: item.price, discountedPrice: item.discountedPrice, qty: item.qty };
    const product = item.product ?? { id: item.productId, title: item.title };
    if (!(await addToCart(product, 1, variant))) return;
    if ((await removeFromWishlist(item.variantId)) && currentUser) {
      addNotification("success", `${item.title} moved to your cart.`);
    }
  };

  // Creates the account on the server, then signs in. Returns
  // { success } or { success: false, error }.
  const register = async ({ firstName, lastName, email, mobile, password }) => {
    try {
      await authRegister({ firstName, lastName, email, mobile, password });
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || "We couldn't create your account. Please try again.",
      };
    }
    return login(email, password);
  };


  const logout = () => {
    setCurrentUser(null);
    localStorage.removeItem("token");
    setWishlist([]);
    setCart([]); // only on this screen: the account keeps its cart
    addNotification("info", "Logged out successfully. Have a nice day!");
  };

  // Saves the signed-in shopper's name and mobile number on the server.
  const updateProfile = async (changes) => {
    if (!currentUser) return false;
    try {
      const response = await authUpdateMe(changes);
      const saved = response.data.data;
      setCurrentUser((prev) => ({ ...prev, ...saved }));
      addNotification("success", "Your profile has been updated.");
      return true;
    } catch (error) {
      addNotification("error", error.response?.data?.message || "Your profile couldn't be saved.");
      return false;
    }
  };


  // Saves the store theme for everyone. Returns true on success.
  const updateThemeConfig = async (newConfig) => {
    try {
      const response = await settingsService.saveTheme(newConfig);
      setThemeConfig({ ...THEME_DEFAULTS, ...response.data.data });
      addNotification("success", response.data.message);
      return true;
    } catch (error) {
      addNotification("error", error.response?.data?.message || "Unable to save the store appearance.");
      return false;
    }
  };
  const resetThemeConfig = async () => {
    try {
      const response = await settingsService.resetTheme();
      setThemeConfig({ ...THEME_DEFAULTS, ...response.data.data });
      addNotification("success", response.data.message);
      return true;
    } catch (error) {
      addNotification("error", error.response?.data?.message || "Unable to reset the store appearance.");
      return false;
    }
  };
  //-----------Refined code Starts ----------------------------------//
  // Cart Actions
  const getUserCart = async () => {
    try {
      const response = await publicCartService.getUserCart();
      if (response.status == 200) {
        setGuestCart([])
        setCart([response.data.data]);
      }
    } catch (error) {
      console.log(error);
    }
  }
  // Returns true if it was added.
  const addToCart = async (product,quantity,variant) => {
    const selectedVariant = variant || "Standard";
    //Only login user will have a cart object into the database for guest user will only store data into localstorage
    if (currentUser) {
      const cartData = {
        cartItems: [{
          variantId: selectedVariant.id,
          qty: quantity
        }]
      }
      try {
        const response = await publicCartService.addToCart(cartData);
        if (response.status == 201) {
          setGuestCart([])
          setCart([response.data.data]);
          return true;
        }
      } catch (error) {
        addNotification("error", error.response?.data?.message || "That couldn't be added to your cart. Please try again.");
      }
    } else {
      if (selectedVariant.qty < quantity) {
        addNotification(
          "error",
          `Only ${selectedVariant.qty} items available in stock.`,
        );
        return false;
      }
      const inCart = gustCart.find((item) => item.selectedVariant.id === selectedVariant.id)?.quantity ?? 0;
      const newQty = inCart + quantity;
      if (newQty > selectedVariant.qty) {
        addNotification("error", `Maximum available stock reached (${selectedVariant.qty} items).`);
        return false;
      }
      setGuestCart((prev) =>
        prev.some((item) => item.selectedVariant.id === selectedVariant.id)
          ? prev.map((item) => (item.selectedVariant.id === selectedVariant.id ? { ...item, quantity: newQty } : item))
          : [...prev, { product, quantity, selectedVariant }],
      );
      addNotification(
        "success",
        inCart
          ? `Updated "${product.title}" quantity to ${newQty} in cart.`
          : `Added "${product.title}" (${selectedVariant.sku}) to cart.`,
      );
      return true;
    }
    return false;
  };
  const applyCoupon = async (code) => {
    try {
      const response = await publicCartService.applyCoupon(code);
      if (response.status == 200) {
        setCart([response.data.data]);
        return true;
      } else {
        addNotification("info",response.data?.message);
        return false;
      }
    } catch (error) {
      addNotification("info",
        error.response?.data?.message ||
        "Something went wrong. Please try again."
      );
      return false;
    }
  }

  // Placement of Orders
  // Places the order. Returns { orderNumber } on success, or { error, status }
  // (409 means the cart or total changed: the page reloads its summary).
  const placeOrder = async (data) => {
    if (!currentUser) {
      return { error: "Please sign in to place your order.",status: 401 };
    }
    try {
      const response = await checkoutService.placeOrder(data);
      setCart([]);
      setOrderNumber(response.data.data);
      addNotification("success",response.data.message);
      return { orderNumber: response.data.data };
    } catch (error) {
      return {
        error: error.response?.data?.message || "We couldn't place your order. Check your connection and try again.",
        status: error.response?.status ?? 0,
      };
    }
  };
  const getOrderData = async (orderNumber) => {
    try {
      const response = await orderService.getOrderData(orderNumber);
      if (response.status == 200) {
        return response.data.data;
      } else {
        addNotification("info",response.data?.message);
        return false;
      }
    } catch (error) {
      addNotification("info","");
      return false;
    }
  }
  const getProductByName = async (searchString) => {
    try {
      const response = await productService.getProducts({search: searchString});
      if (response.status == 200) {
        return response.data.data;
      } else {
        addNotification("info",response.data?.message);
        return false;
      }
    } catch (error) {
      addNotification("info","");
      return false;
    }
  }
  const getOrder = async (orderId) => {
    try {
      const response = await orderService.getOrder(orderId);
      if (response.status == 200) {
        return response.data.data;
      } else {
        addNotification("info",response.data?.message);
        return false;
      }
    } catch (error) {
      addNotification("info","");
      return false;
    }
  }
  const removeCoupon = async () => {
    try {
      const response = await publicCartService.removeCoupon();
      if (response.status == 200) {
        setCart([response.data.data]);
        return true;
      } else {
        addNotification("info",response.data?.message);
        return false;
      }
    } catch (error) {
      addNotification("info","Coupon is invalid or not found, try again with other code");
      return false;
    }
  }
  const getUserAddresses = async () => {
    try {
      const response = await addressService.getUserAddresses();
      if (response.status == 200) {
        setAddresses(response.data.data)
      } else {
        addNotification("info",response.data?.message);
        return false;
      }
    } catch (error) {

    }
  }
  const addAddress = async (form) => {
    try {
      const response = await addressService.addAddress(form);
      if (response.status === 201) {
        addNotification("info",response.data?.message);
        getUserAddresses();
      } else {
        addNotification("info",response.data?.message);
      }
    } catch (error) {
      addNotification("info",
        error.response?.data?.message ||
        "Something went wrong. Please try again."
      );
    }
  }
  const deleteAddress = async (addressId) => {
    try {
      const response = await addressService.deleteAddress(addressId);
      if (response.status === 200) {
        addNotification("info",response.data?.message);
        getUserAddresses();
      } else {
        addNotification("info",response.data?.message);
      }
    } catch (error) {
      addNotification("info",
        error.response?.data?.message ||
        "Something went wrong. Please try again."
      );
    }
  }
  const makeAddressDefault = async (addressId) => {
    try {
      const response = await addressService.updateAddress(addressId,{ isDefault: true });
      if (response.status === 200) {
        addNotification("info",response.data?.message);
        getUserAddresses();
      } else {
        addNotification("info",response.data?.message);
      }
    } catch (error) {
      addNotification("info",
        error.response?.data?.message ||
        "Something went wrong. Please try again."
      );
    }
  }
  const removeFromCart = (productId,variant) => {
    const selectedVariant = variant || "Standard";
    setCart((prev) =>
      prev.filter(
        (item) =>
          !(
            item.product.id === productId &&
            item.selectedVariant === selectedVariant
          ),
      ),
    );
    addNotification("info",`Removed item from cart.`);
  };
  const removeFromUserCart = async (itemId) => {
    try {
      const response = await publicCartService.removeItem(itemId);
      if (response.status == 200) {
        setCart([response.data.data]);
        addNotification("info",`Removed item from cart.`);
      }
    } catch (error) {
      console.log(error);
    }
  }
  const updateGustCartQty = (productId,quantity,variant) => {
    const selectedVariant = variant || "Standard";
    if (quantity <= 0) {
      removeFromCart(productId,selectedVariant);
      return;
    }
    setGuestCart((prev) =>
      prev.map((item) => {
        if (
          item.product.id === productId &&
          item.selectedVariant === selectedVariant
        ) {
          if (quantity > selectedVariant.qty) {
            addNotification(
              "error",
              `Only ${selectedVariant.qty} items available in stock.`,
            );
            return item;
          }
          return { ...item,quantity };
        }
        return item;
      }),
    );
  };
  const updateUserCartQty = async (variantId,qty) => {
    try {
      const response = await publicCartService.updateCartItemQty(variantId,qty);
      if (response.status == 200) {
        setCart([response.data.data]);
      }
    } catch (error) {
      console.log(error);
    }
  }

  const clearCart = async () => {
    if (currentUser) {
      try {
        const response = await publicCartService.deleteCart();
        if (response.status == 200) {
          setCart([]);
          addNotification("info",response.data.message);
        }
      } catch (error) {

      }

    } else {
      setGuestCart([]);
      addNotification("info","Cart cleared successfully");
    }
  };
  // Coupons
  // Auth Operations
  const login = async (email,password) => {
    try {
      const response = await authLogin(email,password);
      if (response.status == 200) {
        const foundUser = response.data.data.user;
        // The token goes first: setting the user starts loading their data.
        localStorage.setItem("token",response.data.data.token);
        // Add anything saved while signed out to the account's wishlist.
        const savedItems = readGuestWishlist();
        if (savedItems.length) {
          try {
            await wishlistService.addToWishlist(savedItems.map((item) => item.variantId));
            localStorage.removeItem(GUEST_WISHLIST);
          } catch (error) {
            if (error.response?.status === 404) localStorage.removeItem(GUEST_WISHLIST); // none are sold any more
            else addNotification("error", error.response?.data?.message || "Your saved items couldn't be added to your wishlist.");
          }
        }
        setCurrentUser(foundUser);
        // Move anything added while signed out into the account's cart, one
        // line at a time so one out-of-stock item doesn't block the rest.
        let moved = 0;
        for (const item of gustCart ?? []) {
          const variantId = item?.selectedVariant?.id;
          const qty = Number(item?.quantity) || 0;
          if (!variantId || qty < 1) continue;
          try {
            await publicCartService.addToCart({ cartItems: [{ variantId,qty }] });
            moved += 1;
          } catch (error) {
            addNotification("error",`${item?.product?.title ?? "An item"} couldn't be moved to your cart: ${error.response?.data?.message ?? "unavailable"}`);
          }
        }
        await getUserCart();
        if (moved) addNotification("info",`${moved} item${moved === 1 ? "" : "s"} from before you signed in ${moved === 1 ? "was" : "were"} added to your cart.`);
        addNotification("success",`Welcome back, ${foundUser.firstName}!`);
        return { success: true };
      }
      return { success: false, error: response.data?.message };
    } catch (error) {
      console.log(error);
      return {
        success: false,
        error: error.response?.data?.message || "Login failed. Please try again.",
      };
    }
  };
  // Category actions return true on success. They don't reload the list:
  // the category page reloads it with its own filters and page.
  const runCategoryAction = async (request, successMessage) => {
    try {
      const response = await request();
      addNotification("success", successMessage ?? response.data.message);
      return true;
    } catch (error) {
      addNotification(
        "error",
        error.response?.data?.errors?.[0]?.message ||
          error.response?.data?.message ||
          "Something went wrong.",
      );
      return false;
    }
  };
  const createCategory = async (name,description) => {
    if (!name || name.trim() === "") {
      addNotification("error","Category name cannot be empty");
      return false;
    }
    const formData = new FormData();
    formData.append("name",name.trim());
    formData.append("description",(description ?? "").trim());
    return runCategoryAction(
      () => categoryService.createCategory(formData),
      `Category "${name.trim()}" added. It stays hidden from the store until you enable it.`,
    );
  };

  const updateCategory = async (catId,newName,newDescription) => {
    if (!catId || !newName || newName.trim() === "") {
      addNotification("error","Category name cannot be empty");
      return false;
    }
    return runCategoryAction(() =>
      categoryService.updateCategoryData(catId, {
        name: newName.trim(),
        description: (newDescription ?? "").trim(),
      }),
    );
  };

  const deleteCategory = (catId) =>
    runCategoryAction(() => categoryService.deleteTheCategory(catId));
  const restoreCategory = (catId) =>
    runCategoryAction(() => categoryService.restoreCategory(catId));
  const toggleCategoryDisabled = (catId,status) =>
    runCategoryAction(() => categoryService.updateCategoryStatus(catId,status));
  // Admin order editor: errors are thrown so the editor can show them.
  const getAdminOrder = async (orderId) => {
    const response = await adminOrderService.getOrder(orderId);
    return response.data.data;
  };
  const updateAdminOrder = async (orderId, data) => {
    const response = await adminOrderService.updateOrder(orderId, data);
    addNotification("success", response.data?.message || "Order updated.");
    return response.data.data;
  };
  const getOrders = async (filters) => {
    try {
      let response = null;
      if (!currentUser) {
        return;
      }
      if (currentUser.role !== 'ADMIN') return;
      response = await adminOrderService.getOrders(filters);
     if (response.status === 200) {
        setOrders(response.data.data);
      }
    } catch (error) {
      addNotification("error", error.response?.data?.message || "Orders couldn't be loaded.");
    }
  }
  //-----------Refined code ends ----------------------------------//
  return (
    <AppContext.Provider
      value={{
        products,
        cart,
        gustCart,
        getUserCart,
        getUserAddresses,
        wishlist,
        orders,
        getOrders,
        currentUser,
        notifications,
        theme,
        themeConfig,
        updateThemeConfig,
        resetThemeConfig,
        categories,
        loadCategories,
        createCategory,
        updateCategory,
        deleteCategory,
        restoreCategory,
        toggleCategoryDisabled,
        addProduct,
        updateProduct,
        deleteProduct,
        restoreProduct,
        addToCart,
        removeFromCart,
        updateGustCartQty,
        updateUserCartQty,
        removeFromUserCart,
        clearCart,
        toggleWishlist,
        loadWishlist,
        removeFromWishlist,
        moveToCart,
        placeOrder,
        login,
        register,
        logout,
        updateProfile,
        addNotification,
        removeNotification,
        toggleTheme,
        loadProducts,
        applyCoupon,
        removeCoupon,
        addresses,
        addAddress,
        deleteAddress,
        makeAddressDefault,
        orderNumber,
        getOrderData,
        orderData,
        getProductByName,
        getAdminOrder,
        updateAdminOrder,
        getOrder,
        setOrderNumber,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};;

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used inside an AppProvider');
  }
  return context;
};
