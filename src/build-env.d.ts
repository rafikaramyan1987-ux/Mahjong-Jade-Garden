/** the build target portal (vite.config.ts `define`); a literal in every build, so other portals' code is dropped */
declare const __PLATFORM__: 'web' | 'gd' | 'crazygames' | 'gamepix' | 'playgama' | 'gamemonetize' | 'y8';
/** Y8 media-recording build only (Y8_RECORDING=1 → dist-y8-recording/): no Y8 SDK, no ads; false in every other build */
declare const __Y8_NO_ADS__: boolean;
