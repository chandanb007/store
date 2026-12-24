const authService = require("../services/authService");
const {success} = require("../helpers/apiResponse");

const register = async (req, res, next) => {
  try {
    const user = await authService.register(req.body);
    return success(
      res,
      "Registration successful! Please log in using your email and password.",
      user,
      201,
    );
  } catch (error) {
    next(error);
  }
};
const login = async (req, res, next) => {
  try {
    const result = await authService.login(req.body);
    return success(res, "User login successfully.", result, 200);
  } catch (error) {
    next(error);
  }
};

const me = async (req, res, next) => {
  try {
    const user = await authService.me(req.user);   
     return success(res, null, user, 200);
  } catch (error) {
    next(error);
  }
};
const updateMe = async (req, res, next) => {
  try {
    const user = await authService.updateMe(req.user.userId, req.body);
    return success(res, "Your profile has been updated.", user, 200);
  } catch (error) {
    next(error);
  }
};

const setPhoto = async (req, res) =>
  success(res, "Your photo has been saved.", await authService.setPhoto(req.user.userId, req.file));
const removePhoto = async (req, res) =>
  success(res, "Your photo has been removed.", await authService.removePhoto(req.user.userId));

const changePassword = async (req, res, next) => {
  try {
    const result = await authService.changePassword(req.user.userId, req.body);
    return success(res, "Your password has been changed. Other devices have been signed out.", result, 200);
  } catch (error) {
    next(error);
  }
};

// The same reply for every email address, registered or not.
const forgotPassword = async (req, res, next) => {
  try {
    authService.requestPasswordReset(req.body);
    return success(res, "If an account uses this email, we've sent it a link to reset the password. It works for 30 minutes.");
  } catch (error) {
    next(error);
  }
};
const resetPassword = async (req, res, next) => {
  try {
    const result = await authService.resetPassword(req.body);
    return success(res, "Your password has been reset. Any devices signed in with the old one have been signed out.", result);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  forgotPassword,
  resetPassword,
    changePassword,
    updateMe,
    setPhoto,
    removePhoto,
    login,
    register,
    me
}