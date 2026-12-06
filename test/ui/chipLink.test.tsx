// @vitest-environment happy-dom
import '../../static/ui/src/shared/domShim'; // first: it runs before any Atlaskit module loads
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChipLink } from '../../static/ui/src/shared/ui';

// A source the viewer can't open comes from the backend with no href (src/resolvers/view.ts hiddenChip):
// it must show as plain text, never as a link.
describe('ChipLink', () => {
  it('links a source the viewer can open', () => {
    render(<ChipLink chip={{ kind: 'done_work', label: 'Done work: SEC-3 Encrypt volumes', href: '/browse/SEC-3' }} />);
    expect(screen.getByRole('link', { name: 'Done work: SEC-3 Encrypt volumes' }).getAttribute('href')).toBe('/browse/SEC-3');
  });

  it('shows a hidden source as text with no link', () => {
    render(<ChipLink chip={{ kind: 'policy', label: "Policy: a page you can't open", href: '' }} />);
    expect(screen.getByText("Policy: a page you can't open").tagName).toBe('SPAN');
    expect(screen.queryByRole('link')).toBeNull();
  });
});
