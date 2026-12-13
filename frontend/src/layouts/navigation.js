export const dashboardPathByRole = {
  OWNER: '/owner',
  EMPLOYEE: '/employee',
  CUSTOMER: '/customer',
};

export const roleNavigation = {
  OWNER: [
    { label: 'Overview', to: '/owner', icon: 'overview' },
    { label: 'Employees', to: '/owner/employees', icon: 'employees' },
    { label: 'Categories', to: '/owner/categories', icon: 'categories' },
    { label: 'Business Hours', to: '/owner/business-hours', icon: 'settings' },
    { label: 'Stations', to: '/owner/stations', icon: 'stations' },
    {
      label: 'Reservations',
      to: '/owner/reservations',
      icon: 'reservations',
    },
    { label: 'Sessions', to: '/owner/sessions', icon: 'sessions' },
    { label: 'Completed Sessions', to: '/owner/completed-sessions', icon: 'sessions' },
    { label: 'Payments', to: '/owner/payments', icon: 'payments' },
    { label: 'Reports', to: '/owner/reports', icon: 'reports' },
    { label: 'Profile', to: '/profile', icon: 'profile' },
  ],
  EMPLOYEE: [
    { label: 'Overview', to: '/employee', icon: 'overview' },
    { label: 'Stations', to: '/employee/stations', icon: 'stations' },
    {
      label: 'Reservations',
      to: '/employee/reservations',
      icon: 'reservations',
    },
    { label: 'Sessions', to: '/employee/sessions', icon: 'sessions' },
    { label: 'Completed Sessions', to: '/employee/completed-sessions', icon: 'sessions' },
    { label: 'Payments', to: '/employee/payments', icon: 'payments' },
    { label: 'Profile', to: '/profile', icon: 'profile' },
  ],
  CUSTOMER: [
    { label: 'Overview', to: '/customer', icon: 'overview' },
    { label: 'Facilities', to: '/customer/facilities', icon: 'stations' },
    {
      label: 'My reservations',
      to: '/customer/reservations',
      icon: 'reservations',
    },
    { label: 'My payments', to: '/customer/payments', icon: 'payments' },
    { label: 'Profile', to: '/profile', icon: 'profile' },
  ],
};

export const dashboardTitles = {
  OWNER: 'Owner dashboard',
  EMPLOYEE: 'Operations dashboard',
  CUSTOMER: 'Customer dashboard',
};
