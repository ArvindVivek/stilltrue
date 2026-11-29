// @vitest-environment happy-dom
import '../../static/ui/src/shared/domShim'; // first: it runs before any Atlaskit module loads
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import * as icons from '../../static/ui/src/shared/icons';

// Regression: in a production Vite build the Atlaskit icon default import arrives as `{ default: Icon }`, which made the
// sent-answers panel and every lozenge fail with React error 130. shared/icons.ts unwraps it; every screen imports from there.
describe('shared icons', () => {
  it('exports renderable components', () => {
    for (const [name, Icon] of Object.entries(icons)) {
      expect(() => render(<Icon label="" />), name).not.toThrow();
    }
  });
});
