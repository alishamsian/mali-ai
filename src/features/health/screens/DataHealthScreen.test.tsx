import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { emptySnapshot } from '../../../database/schema/snapshot';
import { fa } from '../../../i18n/fa';
import { useFinanceStore } from '../../../store/finance/store';
import { DataHealthScreen } from './DataHealthScreen';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

test('an empty install shows incomplete comparison and opens bank connection from the suggested action', () => {
  useFinanceStore.setState({ snapshot: emptySnapshot() });
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 393, height: 873 },
        insets: { top: 24, right: 0, bottom: 0, left: 0 },
      }}>
      <DataHealthScreen />
    </SafeAreaProvider>,
  );
  expect(screen.getByText(fa.health.insufficient)).toBeTruthy();
  expect(screen.queryByText(fa.health.allGood)).toBeNull();
  expect(screen.getByText(fa.health.scanDisabled)).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: fa.health.connectBank }));
  expect(mockNavigate).toHaveBeenCalledWith('SmsSetup');
});
