export function validateBody(validator) {
  return (req, res, next) => {
    try {
      req.validatedBody = validator(req.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function validateQuery(validator) {
  return (req, res, next) => {
    try {
      req.validatedQuery = validator(req.query);
      next();
    } catch (error) {
      next(error);
    }
  };
}
