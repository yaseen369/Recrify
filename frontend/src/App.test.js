import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App, { isValidHrLogin } from './App';

beforeEach(() => {
  localStorage.clear();
});

test('accepts the demo HR credentials', async () => {
  render(<App />);

  userEvent.click(screen.getByRole('button', { name: /hr login/i }));
  userEvent.type(screen.getByLabelText(/username/i), 'hr');
  userEvent.type(screen.getByLabelText(/password/i), '123456');
  userEvent.click(screen.getByRole('button', { name: /^continue$/i }));

  expect(await screen.findByText(/HR login successful/i)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /create job/i })).toBeInTheDocument();
});

test('validates HR login with trimmed input and case-insensitive username', () => {
  expect(isValidHrLogin(' HR ', ' 123456 ')).toBe(true);
  expect(isValidHrLogin('candidate', '123456')).toBe(false);
});
