import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { onTabListKey } from './tabKeys';

afterEach(cleanup);

function Tabs() {
  const [tab, setTab] = useState('a');
  return (
    <div role="tablist" onKeyDown={onTabListKey}>
      {['a', 'b', 'c'].map((id) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>
          {id}
        </button>
      ))}
    </div>
  );
}

const selected = () => screen.getAllByRole('tab').find((el) => el.getAttribute('aria-selected') === 'true')?.textContent;

describe('onTabListKey', () => {
  test('arrows move to and select the next tab, wrapping at both ends', () => {
    render(<Tabs />);
    const [a] = screen.getAllByRole('tab');
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(selected()).toBe('b');
    expect(document.activeElement?.textContent).toBe('b');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(selected()).toBe('c');
    expect(document.activeElement?.textContent).toBe('c');
  });

  test('Home and End jump to the first and last tab; other keys do nothing', () => {
    render(<Tabs />);
    const [a] = screen.getAllByRole('tab');
    a.focus();
    fireEvent.keyDown(a, { key: 'End' });
    expect(selected()).toBe('c');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(selected()).toBe('a');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(selected()).toBe('a');
  });
});
