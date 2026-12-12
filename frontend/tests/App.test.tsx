import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../src/App';

describe('NEXUS AI Phase 2 UI', () => {
  it('renders the landing page hero headline and CTA buttons', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);
    const heading = await screen.findByRole(
      'heading',
      { level: 1 },
      { timeout: 15000 }
    );
    expect(heading).toHaveTextContent(/Your Data\. Your Intelligence\. Your Future\./i);
    expect(screen.getByRole('button', { name: /Start Analyzing/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Explore Demo/i })).toBeInTheDocument();
  }, 20000);

  it('navigates to dashboard via Explore Demo and renders all 15 sidebar items', async () => {
    window.history.pushState({}, '', '/');
    const user = userEvent.setup();
    render(<App />);

    const demoBtn = await screen.findByRole(
      'button',
      { name: /Explore Demo/i },
      { timeout: 15000 }
    );
    await user.click(demoBtn);

    expect(
      await screen.findByText(/Workspace Overview/i, {}, { timeout: 15000 })
    ).toBeInTheDocument();

    const expectedLabels = [
      'Overview',
      'Projects',
      'Dataset Manager',
      'Data Cleaning',
      'Exploratory Data Analysis',
      '3D Visualization Studio',
      'AutoML Studio',
      'Model Comparison',
      'Prediction Center',
      'AI Data Assistant',
      'Explainable AI',
      'Reports',
      'Activity History',
      'Settings',
      'Logout',
    ];
    for (const label of expectedLabels) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  }, 20000);
});
