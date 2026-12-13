import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/Button.jsx';
import FormField from '../../components/FormField.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import {
  createEmployee,
  getEmployees,
  setEmployeeStatus,
  updateEmployee,
} from '../../services/ownerManagementService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import {
  validateEmployeeCreation,
  validateEmployeeDetails,
} from '../../utils/managementValidation.js';

const emptyCreateForm = {
  name: '',
  email: '',
  password: '',
  passwordConfirmation: '',
};

function FeedbackMessage({ message, type = 'error' }) {
  if (!message) return null;
  return (
    <div className={`notice notice--${type}`} role={type === 'error' ? 'alert' : 'status'}>
      {message}
    </div>
  );
}

export default function EmployeesPage() {
  const [employees, setEmployees] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(emptyCreateForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '' });
  const [editErrors, setEditErrors] = useState({});
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [busyStatusId, setBusyStatusId] = useState(null);

  useEffect(() => {
    let active = true;
    setEmployees(null);
    setLoadError('');

    getEmployees()
      .then((result) => {
        if (active) setEmployees(result);
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const employeeRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (employees || [])
      .filter((employee) => employee.role === 'EMPLOYEE')
      .filter((employee) => (
        !query ||
        employee.name.toLowerCase().includes(query) ||
        employee.email.toLowerCase().includes(query)
      ));
  }, [employees, search]);

  function updateCreateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
    setFormError('');
  }

  async function handleCreate(event) {
    event.preventDefault();
    const errors = validateEmployeeCreation(form);
    setFieldErrors(errors);
    setFormError('');
    setSuccessMessage('');
    if (Object.keys(errors).length > 0) return;

    setIsCreating(true);
    try {
      const employee = await createEmployee({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
      });
      if (employee.role !== 'EMPLOYEE') {
        throw new Error('The API did not return an employee account.');
      }
      setEmployees((current) => [employee, ...(current || [])]);
      setForm(emptyCreateForm);
      setFieldErrors({});
      setSuccessMessage('Employee account created.');
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setIsCreating(false);
    }
  }

  function beginEdit(employee) {
    if (employee.role !== 'EMPLOYEE') return;
    setEditingEmployee(employee);
    setEditForm({ name: employee.name, email: employee.email });
    setEditErrors({});
    setEditError('');
    setStatusError('');
    setSuccessMessage('');
  }

  function cancelEdit() {
    setEditingEmployee(null);
    setEditErrors({});
    setEditError('');
  }

  async function handleEdit(event) {
    event.preventDefault();
    if (!editingEmployee || editingEmployee.role !== 'EMPLOYEE') return;

    const errors = validateEmployeeDetails(editForm);
    setEditErrors(errors);
    setEditError('');
    if (Object.keys(errors).length > 0) return;

    const changes = {};
    if (editForm.name.trim() !== editingEmployee.name) changes.name = editForm.name.trim();
    const normalizedEmail = editForm.email.trim().toLowerCase();
    if (normalizedEmail !== editingEmployee.email) changes.email = normalizedEmail;
    if (Object.keys(changes).length === 0) {
      setEditError('Change the employee name or email before saving.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const updatedEmployee = await updateEmployee(editingEmployee.id, changes);
      if (updatedEmployee.role !== 'EMPLOYEE') {
        throw new Error('The API did not return an employee account.');
      }
      setEmployees((current) => current.map((employee) => (
        employee.id === updatedEmployee.id ? updatedEmployee : employee
      )));
      setEditingEmployee(null);
      setSuccessMessage('Employee details updated.');
    } catch (error) {
      setEditError(getApiErrorMessage(error));
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function changeStatus(employee, status) {
    if (employee.role !== 'EMPLOYEE') return;
    setBusyStatusId(employee.id);
    setStatusError('');
    setSuccessMessage('');
    try {
      const updatedEmployee = await setEmployeeStatus(employee.id, status);
      if (updatedEmployee.role !== 'EMPLOYEE') {
        throw new Error('The API did not return an employee account.');
      }
      setEmployees((current) => current.map((item) => (
        item.id === updatedEmployee.id ? updatedEmployee : item
      )));
      setConfirmDeactivateId(null);
      setSuccessMessage(
        status === 'ACTIVE' ? 'Employee account activated.' : 'Employee account deactivated.',
      );
    } catch (error) {
      setStatusError(getApiErrorMessage(error));
    } finally {
      setBusyStatusId(null);
    }
  }

  return (
    <section className="page-section">
      <PageHeading
        eyebrow="Owner management"
        title="Employee management"
        description="Create employee accounts, update contact details, and manage account access."
      />

      <div className="management-stack">
        <section className="management-card" aria-labelledby="create-employee-title">
          <div className="management-card__heading">
            <div>
              <h2 id="create-employee-title">Create employee</h2>
              <p>The server assigns the EMPLOYEE role. Passwords are never displayed or returned.</p>
            </div>
          </div>
          <FeedbackMessage message={formError} />
          <FeedbackMessage message={successMessage} type="success" />
          <form className="management-form" onSubmit={handleCreate} noValidate>
            <div className="management-form-grid">
              <FormField
                id="employee-name"
                label="Full name"
                name="name"
                autoComplete="name"
                maxLength={100}
                required
                value={form.name}
                onChange={updateCreateField}
                error={fieldErrors.name}
              />
              <FormField
                id="employee-email"
                label="Email address"
                type="email"
                name="email"
                autoComplete="email"
                maxLength={254}
                required
                value={form.email}
                onChange={updateCreateField}
                error={fieldErrors.email}
              />
              <FormField
                id="employee-password"
                label="Temporary password"
                type="password"
                name="password"
                autoComplete="new-password"
                required
                value={form.password}
                onChange={updateCreateField}
                error={fieldErrors.password}
              />
              <FormField
                id="employee-password-confirmation"
                label="Confirm password"
                type="password"
                name="passwordConfirmation"
                autoComplete="new-password"
                required
                value={form.passwordConfirmation}
                onChange={updateCreateField}
                error={fieldErrors.passwordConfirmation}
              />
            </div>
            <div className="management-form__actions">
              <Button type="submit" disabled={isCreating}>
                {isCreating ? 'Creating…' : 'Create employee'}
              </Button>
            </div>
          </form>
        </section>

        <section className="management-card" aria-labelledby="employee-list-title">
          <div className="management-card__heading management-card__heading--tools">
            <div>
              <h2 id="employee-list-title">Employees</h2>
              <p>Only employee accounts are returned by the Owner-only API.</p>
            </div>
            <FormField
              id="employee-search"
              label="Search employees"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name or email"
            />
          </div>
          <FeedbackMessage message={statusError} />
          {employees === null && !loadError && (
            <div className="management-state" role="status">Loading employees…</div>
          )}
          {loadError && (
            <div className="management-state management-state--error" role="alert">
              <p>Employees could not be loaded: {loadError}</p>
              <Button
                className="button--secondary button--small"
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </Button>
            </div>
          )}
          {employees && employeeRows.length === 0 && (
            <div className="empty-state empty-state--compact">
              <h3>{employees.some((employee) => employee.role === 'EMPLOYEE')
                ? 'No matching employees'
                : 'No employees yet'}
              </h3>
              <p>
                {employees.some((employee) => employee.role === 'EMPLOYEE')
                  ? 'Try another name or email search.'
                  : 'New employee accounts will appear here.'}
              </p>
            </div>
          )}
          {employees && employeeRows.length > 0 && (
            <div className="table-scroll">
              <table className="management-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Email</th>
                    <th scope="col">Status</th>
                    <th scope="col">Created</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeRows.map((employee) => (
                    <tr key={employee.id}>
                      <td data-label="Name">{employee.name}</td>
                      <td data-label="Email">{employee.email}</td>
                      <td data-label="Status"><StatusPill status={employee.status} /></td>
                      <td data-label="Created">{employee.createdAt
                        ? new Date(employee.createdAt).toLocaleDateString('en-GB')
                        : '—'}
                      </td>
                      <td data-label="Actions">
                        <div className="management-row-actions">
                          <Button
                            className="button--secondary button--small"
                            type="button"
                            onClick={() => beginEdit(employee)}
                          >
                            Edit details
                          </Button>
                          <Button
                            className="button--secondary button--small"
                            type="button"
                            disabled={busyStatusId === employee.id}
                            onClick={() => (
                              employee.status === 'ACTIVE'
                                ? setConfirmDeactivateId(employee.id)
                                : changeStatus(employee, 'ACTIVE')
                            )}
                          >
                            {employee.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                        {confirmDeactivateId === employee.id && (
                          <div className="confirm-action">
                            <span>Deactivate {employee.name}?</span>
                            <Button
                              className="button--danger button--small"
                              type="button"
                              disabled={busyStatusId === employee.id}
                              onClick={() => changeStatus(employee, 'INACTIVE')}
                            >
                              {busyStatusId === employee.id ? 'Saving…' : 'Confirm'}
                            </Button>
                            <Button
                              className="button--secondary button--small"
                              type="button"
                              onClick={() => setConfirmDeactivateId(null)}
                            >
                              Keep active
                            </Button>
                          </div>
                        )}
                        {editingEmployee?.id === employee.id && (
                          <form className="inline-edit-form" onSubmit={handleEdit} noValidate>
                            <FormField
                              id={`edit-employee-name-${employee.id}`}
                              label="Name"
                              maxLength={100}
                              value={editForm.name}
                              onChange={(event) => setEditForm((current) => ({
                                ...current,
                                name: event.target.value,
                              }))}
                              error={editErrors.name}
                            />
                            <FormField
                              id={`edit-employee-email-${employee.id}`}
                              label="Email"
                              type="email"
                              maxLength={254}
                              value={editForm.email}
                              onChange={(event) => setEditForm((current) => ({
                                ...current,
                                email: event.target.value,
                              }))}
                              error={editErrors.email}
                            />
                            <FeedbackMessage message={editError} />
                            <div className="management-row-actions">
                              <Button type="submit" disabled={isSavingEdit}>
                                {isSavingEdit ? 'Saving…' : 'Save details'}
                              </Button>
                              <Button
                                className="button--secondary"
                                type="button"
                                disabled={isSavingEdit}
                                onClick={cancelEdit}
                              >
                                Cancel
                              </Button>
                            </div>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
