// Polyfills first: Supabase and the Solana libraries need them at import time.
import 'react-native-get-random-values';
import 'react-native-url-polyfill/auto';
import { Buffer } from 'buffer';
global.Buffer = global.Buffer || Buffer;

// Background tasks must be defined at the top level, before the app renders.
require('./src/lib/background');

require('expo-router/entry');
