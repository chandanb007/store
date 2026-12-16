const validate = (schema) => {
  return (req, res, next) => {

    // A request with no body still runs through the schema's required checks.
    const { error, value } = schema.validate(req.body ?? {}, {
      abortEarly: true
    });

    if (error) {
      return res.status(400).json({
        success: false,
        // Say what's wrong ("PIN code must be 6 digits."), not just "Validation failed".
        message: error.details[0].message.replace(/"/g, ""),
        errors: error.details.map(item => ({
          field: item.path[0],
          message: item.message
        }))
      });
    }

    // Use the cleaned values (trimmed strings, defaults filled in).
    req.body = value;
    next();
  };
};

module.exports = validate;