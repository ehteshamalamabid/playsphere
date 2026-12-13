import { hashPassword, verifyPassword } from '../../utils/password.js';
import { toPublicUser } from '../auth/auth.services.js';
import { HttpError } from '../../utils/httpError.js';

function isUniqueEmailError(error) {
  return error.code === 'P2002' && error.meta?.target?.includes('email');
}

function emailConflict(error) {
  if (isUniqueEmailError(error)) {
    throw new HttpError(409, 'An account with this email already exists');
  }
  throw error;
}

export function createUserService(prisma) {
  return {
    async getAccount(userId) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) throw new HttpError(404, 'Account not found');
      return toPublicUser(user);
    },

    async updateOwnAccount(userId, changes) {
      const current = await prisma.user.findUnique({ where: { id: userId } });
      if (!current) throw new HttpError(404, 'Account not found');

      const data = {};
      if (changes.name !== undefined) data.name = changes.name;
      if (changes.email !== undefined) data.email = changes.email;
      if (changes.contactNumber !== undefined) data.contactNumber = changes.contactNumber;
      if (changes.password !== undefined) {
        if (!(await verifyPassword(changes.currentPassword, current.passwordHash))) {
          throw new HttpError(400, 'Current password is incorrect');
        }
        data.passwordHash = await hashPassword(changes.password);
      }

      try {
        return toPublicUser(
          await prisma.user.update({ where: { id: userId }, data }),
        );
      } catch (error) {
        emailConflict(error);
      }
    },

    async listEmployees() {
      const employees = await prisma.user.findMany({
        where: { role: 'EMPLOYEE' },
        orderBy: { createdAt: 'desc' },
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
      return employees.map(toPublicUser);
    },

    async createEmployee({ name, email, password }) {
      try {
        return toPublicUser(
          await prisma.user.create({
            data: {
              name,
              email,
              passwordHash: await hashPassword(password),
              role: 'EMPLOYEE',
              status: 'ACTIVE',
            },
          }),
        );
      } catch (error) {
        emailConflict(error);
      }
    },

    async updateEmployee(employeeId, changes) {
      const employee = await prisma.user.findFirst({
        where: { id: employeeId, role: 'EMPLOYEE' },
        select: { id: true },
      });
      if (!employee) throw new HttpError(404, 'Employee account not found');

      const data = {};
      if (changes.name !== undefined) data.name = changes.name;
      if (changes.email !== undefined) data.email = changes.email;
      if (changes.password !== undefined) {
        data.passwordHash = await hashPassword(changes.password);
      }

      try {
        return toPublicUser(
          await prisma.user.update({ where: { id: employeeId }, data }),
        );
      } catch (error) {
        emailConflict(error);
      }
    },

    async setEmployeeStatus(employeeId, status) {
      const employee = await prisma.user.findFirst({
        where: { id: employeeId, role: 'EMPLOYEE' },
        select: { id: true },
      });
      if (!employee) throw new HttpError(404, 'Employee account not found');

      return toPublicUser(
        await prisma.user.update({
          where: { id: employeeId },
          data: {
            status,
            deactivatedAt: status === 'INACTIVE' ? new Date() : null,
          },
        }),
      );
    },
  };
}
