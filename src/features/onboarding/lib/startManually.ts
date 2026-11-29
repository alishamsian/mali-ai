import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';
import { useFinanceStore } from '../../../store/finance/store';

export function startManually(navigation: Pick<NativeStackNavigationProp<RootStackParamList>, 'reset'>) {
  useFinanceStore.getState().completeOnboarding(false);
  navigation.reset({
    index: 1,
    routes: [{ name: 'Main' }, { name: 'AddTransaction', params: { mode: 'expense' } }],
  });
}
