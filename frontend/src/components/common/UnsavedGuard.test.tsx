import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { afterEach, beforeAll, expect, test } from 'vitest';
import { setLocale, t } from '@/i18n';
import { UnsavedGuard } from './UnsavedGuard';

// jsdom has no modal dialogs: open and close are all the guard needs here
beforeAll(() => {
  setLocale('en');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

function Form() {
  const [text, setText] = useState('');
  return (
    <>
      <UnsavedGuard when={text !== ''} />
      <input aria-label="title" value={text} onChange={(e) => setText(e.target.value)} />
      <Link to="/other">away</Link>
      <Link to="/form?tab=2">same page</Link>
      <Link to="/form?jobId=2">other job</Link>
    </>
  );
}

function open() {
  const router = createMemoryRouter(
    [
      { path: '/form', element: <Form /> },
      { path: '/other', element: <p>other page</p> },
    ],
    { initialEntries: ['/form'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

test('a clean form is left without a question', async () => {
  open();
  fireEvent.click(screen.getByText('away'));
  expect(await screen.findByText('other page')).toBeTruthy();
});

test('a changed form asks: staying keeps the text, leaving goes on', async () => {
  const router = open();
  fireEvent.change(screen.getByLabelText('title'), { target: { value: 'Lost title' } });
  fireEvent.click(screen.getByText('away'));
  expect(await screen.findByRole('dialog', { name: t('unsaved.title') })).toBeTruthy();

  fireEvent.click(screen.getByText(t('unsaved.stay')));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(router.state.location.pathname).toBe('/form');
  expect(screen.getByLabelText<HTMLInputElement>('title').value).toBe('Lost title');

  fireEvent.click(screen.getByText('away'));
  fireEvent.click(await screen.findByText(t('unsaved.leave')));
  expect(await screen.findByText('other page')).toBeTruthy();
});

test('only a query change that opens another job asks', async () => {
  const router = open();
  fireEvent.change(screen.getByLabelText('title'), { target: { value: 'x' } });
  fireEvent.click(screen.getByText('same page'));
  await waitFor(() => expect(router.state.location.search).toBe('?tab=2'));
  fireEvent.click(screen.getByText('other job'));
  expect(await screen.findByRole('dialog')).toBeTruthy();
  expect(router.state.location.search).toBe('?tab=2');
});
