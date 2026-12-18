/**
 * expo-camera, which has no camera outside a device. The view renders as an
 * inspectable element carrying its props, so a test can fire a scan by
 * calling the element's own `onBarcodeScanned`.
 */
import React from 'react';

export function CameraView(props) {
  return React.createElement('CameraView', props);
}

export const useCameraPermissions = () => [{ granted: true, status: 'granted' }, () => Promise.resolve(undefined)];
