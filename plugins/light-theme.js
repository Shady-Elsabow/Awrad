// The app draws its own light and dark themes, so Android's theme stays light even when the phone is in dark mode: a
// DayNight theme made the phone want white status-bar icons while the app asked for dark ones, and the bar flickered.
const { withAndroidStyles } = require('expo/config-plugins');

module.exports = (config) => withAndroidStyles(config, (c) => {
  const theme = c.modResults.resources.style.find((s) => s.$.name === 'AppTheme');
  theme.$.parent = 'Theme.AppCompat.Light.NoActionBar';
  theme.item = theme.item.filter((i) => !['android:windowLightStatusBar', 'android:forceDarkAllowed'].includes(i.$.name));
  theme.item.push({ $: { name: 'android:windowLightStatusBar' }, _: 'true' }, { $: { name: 'android:forceDarkAllowed' }, _: 'false' });
  return c;
});
