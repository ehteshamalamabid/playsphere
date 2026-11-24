import { verifyAccessToken } from '../utils/jwt.js';
import { HttpError } from '../utils/httpError.js';

function unauthorized() {
  return new HttpError(401, 'Authentication is required');
}

export function createAuthenticate(prisma, { verifyToken = verifyAccessToken } = {}) {
  return async function authenticate(req, res, next) {
    const authorization = req.get('authorization');
    const match = authorization?.match(/^Bearer\s+(\S+)$/i);
    if (!match) {
      return next(unauthorized());
    }

    let payload;
    try {
      payload = verifyToken(match[1]);
    } catch (error) {
      if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name)) {
        return next(unauthorized());
      }
      return next(error);
    }

    if (!payload || typeof payload.sub !== 'string') {
      return next(unauthorized());
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!user || user.status !== 'ACTIVE') {
        return next(unauthorized());
      }

      req.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
