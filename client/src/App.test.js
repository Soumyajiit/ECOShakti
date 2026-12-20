import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock(
  'react-router-dom',
  () => ({
    Link: ({ children, to }) => <a href={to}>{children}</a>,
    useNavigate: () => jest.fn(),
  }),
  { virtual: true }
);

import KpiGrid from './components/Dashboard/KpiGrid';
import SimulatorControlBar from './components/Dashboard/SimulatorControlBar';
import LoginPage from './pages/LoginPage';
import { AuthProvider } from './context/AuthContext';

test('LoginPage renders Demo Operator Login button and form fields', () => {
  render(
    <AuthProvider>
      <LoginPage />
    </AuthProvider>
  );

  expect(screen.getByText('ECOSHAKTI')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Email Address')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Password')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Demo Operator Login/i })).toBeInTheDocument();
});

test('KpiGrid displays live power, battery status, and islanded grid state accurately', () => {
  render(
    <KpiGrid
      frame={{
        generationW: 2850,
        irradianceWm2: 810,
        pvVoltageV: 368.4,
        consumptionW: 1120,
        applianceLoadW: 780,
        baseLoadW: 340,
        batterySoc: 78.5,
        batteryVoltageV: 52.1,
        batteryTempC: 31.2,
        batteryPowerW: 1730,
        batteryStatus: 'Charging',
        gridPowerW: 0,
        gridStatus: 'Islanded',
        faultCode: 'grid_outage',
      }}
      todaySummary={{
        generationKwh: 14.6,
        consumptionKwh: 9.2,
        savingsInr: 82.4,
        co2AvoidedKg: 11.97,
      }}
    />
  );

  expect(screen.getByText('2850 W')).toBeInTheDocument();
  expect(screen.getByText('1120 W')).toBeInTheDocument();
  expect(screen.getByText('78.5%')).toBeInTheDocument();
  expect(screen.getByText('Charging')).toBeInTheDocument();
  expect(screen.getAllByText('Islanded').length).toBeGreaterThanOrEqual(1);
});

test('SimulatorControlBar calls onUpdate when fault scenario changes', async () => {
  const onUpdate = jest.fn().mockResolvedValue({});
  const onReset = jest.fn().mockResolvedValue({});

  render(
    <SimulatorControlBar
      config={{ weather: 'clear', timeScale: 60, faultCode: 'none', isPaused: false, simTime: '12:30' }}
      options={{}}
      onUpdate={onUpdate}
      onReset={onReset}
    />
  );

  const selects = screen.getAllByRole('combobox');
  fireEvent.change(selects[3], { target: { value: 'pv_soiling_fault' } });
  expect(onUpdate).toHaveBeenCalledWith({ faultCode: 'pv_soiling_fault' });
  await waitFor(() => expect(selects[3]).not.toBeDisabled());
});
