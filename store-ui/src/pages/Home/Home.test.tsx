import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home';

test('renders deals and categories', async () => {
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>
  );
  expect(screen.getByText(/deals of the day/i)).toBeInTheDocument();
  expect(screen.getByText(/shop by category/i)).toBeInTheDocument();
  expect(await screen.findByText(/lightweight running shoes/i)).toBeInTheDocument();
});
