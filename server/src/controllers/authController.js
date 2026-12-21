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

const changePassword = async (req, res, next) => {
  try {
    const result = await authService.changePassword(req.user.userId, req.body);
    return success(res, "Your password has been changed. Other devices have been signed out.", result, 200);
  } catch (error) {
    next(error);
  }
};

module.exports = {
    changePassword,
    updateMe,
    login,
    register,
    me
}