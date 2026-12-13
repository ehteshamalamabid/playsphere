import { hashPassword, verifyPassword } from '../../utils/password.js';
import { assertJwtConfiguration, signAccessToken } from '../../utils/jwt.js';
import { HttpError } from '../../utils/httpError.js';

export function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    contactNumber: user.contactNumber ?? null,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function isUniqueEmailError(error) {
  return error.code === 'P2002' && error.meta?.target?.includes('email');
}

export function createAuthService(
  prisma,
  { hash = hashPassword, compare = verifyPassword, signToken = signAccessToken } = {},
) {
  return {
    async registerCustomer({ name, email, password, contactNumber }) {
      assertJwtConfiguration();
      try {
        const user = await prisma.user.create({
          data: {
            name,
            email,
            contactNumber: contactNumber ?? null,
            passwordHash: await hash(password),
            role: 'CUSTOMER',
            status: 'ACTIVE',
          },
        });
        return {
          user: toPublicUser(user),
          token: signToken(user),
        };
      } catch (error) {
        if (isUniqueEmailError(error)) {
          throw new HttpError(409, 'An account with this email already exists');
        }
        throw error;
      }
    },

    async login({ email, password }) {
      const user = await prisma.user.findUnique({ where: { email } });
      if (
        !user ||
        user.status !== 'ACTIVE' ||
        !(await compare(password, user.passwordHash))
      ) {
        throw new HttpError(401, 'Invalid email or password');
      }
      return {
        user: toPublicUser(user),
        token: signToken(user),
      };
    },
  };
}
