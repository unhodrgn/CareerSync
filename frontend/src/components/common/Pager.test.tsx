import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { t } from '@/i18n';
import { Pager } from './Pager';

afterEach(cleanup);

describe('Pager', () => {
  test('renders nothing when everything fits on one page', () => {
    const { container } = render(<Pager total={20} limit={20} offset={0} onChange={() => undefined} />);
    expect(container.innerHTML).toBe('');
  });

  test('moves by one page and stops at both ends', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Pager total={45} limit={20} offset={0} onChange={onChange} />);
    const prev = screen.getByRole('button', { name: t('common.prevPage') });
    const next = screen.getByRole('button', { name: t('common.nextPage') });
    expect(screen.getByRole('navigation', { name: t('common.pagination') }).textContent).toContain(
      t('common.pageOf', { page: 1, pages: 3 }),
    );
    expect(prev).toHaveProperty('disabled', true);
    fireEvent.click(next);
    expect(onChange).toHaveBeenLastCalledWith(20);

    rerender(<Pager total={45} limit={20} offset={40} onChange={onChange} />);
    expect(screen.getByText(t('common.pageOf', { page: 3, pages: 3 }))).toBeTruthy();
    expect(next).toHaveProperty('disabled', true);
    fireEvent.click(prev);
    expect(onChange).toHaveBeenLastCalledWith(20);
  });
});
