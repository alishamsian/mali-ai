import React from 'react';
import { Linking } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { completeSignInFromUrl } from '../../services/supabase/auth';
import { useFinanceStore } from '../../store/finance/store';
import { useCloudAuthLinks } from './useCloudAuthLinks';

jest.mock('../../services/supabase/auth', () => ({
  completeSignInFromUrl: jest.fn(async () => ({ ok: true })),
  isAuthRedirect: (url: string | null) => Boolean(url && url.startsWith('poolet://auth')),
}));
jest.mock('../../components/ui/AppAlert', () => ({ appAlert: jest.fn() }));

const exchange = completeSignInFromUrl as jest.Mock;

function Probe() {
  useCloudAuthLinks();
  return null;
}

describe('useCloudAuthLinks', () => {
  let emit: ((event: { url: string }) => void) | null = null;

  beforeEach(() => {
    exchange.mockClear();
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
    jest.spyOn(Linking, 'addEventListener').mockImplementation(((_type: string, handler: (event: { url: string }) => void) => {
      emit = handler;
      return { remove: jest.fn() };
    }) as never);
    useFinanceStore.setState({ completeCloudSignIn: jest.fn(async () => undefined) } as never);
  });

  it('exchanges a sign-in link once, then uploads, even if the link is delivered twice', async () => {
    render(<Probe />);
    await act(async () => {
      emit?.({ url: 'poolet://auth?code=abc' });
      emit?.({ url: 'poolet://auth?code=abc' });
    });
    expect(exchange).toHaveBeenCalledTimes(1);
    expect(useFinanceStore.getState().completeCloudSignIn).toHaveBeenCalledTimes(1);
  });

  it('ignores links that are not sign-in links', async () => {
    render(<Probe />);
    await act(async () => {
      emit?.({ url: 'poolet://add' });
    });
    expect(exchange).not.toHaveBeenCalled();
  });
});
