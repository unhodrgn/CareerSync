import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { useDismiss } from './useDismiss';
afterEach(cleanup);

function Popover() {
  const [open, setOpen] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, ref, () => setOpen(false));
  return (
    <>
      <button type="button">outside</button>
      <div ref={ref}>{open ? <button type="button">inside</button> : 'closed'}</div>
    </>
  );
}

describe('useDismiss', () => {
  test('a press inside keeps it open, a press outside closes it', () => {
    render(<Popover />);
    fireEvent.mouseDown(screen.getByText('inside'));
    expect(screen.getByText('inside')).toBeTruthy();
    fireEvent.mouseDown(screen.getByText('outside'));
    expect(screen.getByText('closed')).toBeTruthy();
  });

  test('Escape closes it', () => {
    render(<Popover />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('closed')).toBeTruthy();
  });
});
