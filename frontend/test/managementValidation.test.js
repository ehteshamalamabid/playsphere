import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  validateCategoryDetails,
  validateEmployeeCreation,
  validateEmployeeDetails,
  validateStationDetails,
} from '../src/utils/managementValidation.js';

test('employee creation validates backend-compatible fields and UTF-8 password length', () => {
  assert.deepEqual(
    validateEmployeeCreation({
      name: 'Employee One',
      email: 'employee@example.test',
      password: 'secure-password',
      passwordConfirmation: 'secure-password',
    }),
    {},
  );
  assert.equal(
    validateEmployeeCreation({
      name: ' ',
      email: 'bad',
      password: 'short',
      passwordConfirmation: 'different',
    }).passwordConfirmation,
    'Passwords do not match.',
  );
  assert.ok(
    validateEmployeeCreation({
      name: 'Employee One',
      email: 'employee@example.test',
      password: 'é'.repeat(37),
      passwordConfirmation: 'é'.repeat(37),
    }).password,
  );
});

test('employee detail edits require valid name and email', () => {
  assert.deepEqual(
    validateEmployeeDetails({ name: 'Updated Employee', email: 'updated@example.test' }),
    {},
  );
  assert.ok(validateEmployeeDetails({ name: '', email: 'not-an-email' }).email);
});

test('category and station pricing reject zero and malformed decimal values', () => {
  assert.deepEqual(
    validateCategoryDetails({ name: 'Standard PC', baseHourlyRate: '75.00' }),
    {},
  );
  assert.ok(validateCategoryDetails({ name: 'Standard PC', baseHourlyRate: '0' }).baseHourlyRate);
  assert.deepEqual(
    validateStationDetails({
      stationNumber: 'PC-01',
      categoryId: 'category-id',
      hourlyRateOverride: '',
    }),
    {},
  );
  assert.ok(
    validateStationDetails({
      stationNumber: 'PC-01',
      categoryId: 'category-id',
      hourlyRateOverride: '10.999',
    }).hourlyRateOverride,
  );
});
