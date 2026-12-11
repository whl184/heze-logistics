// Phone numbers and pickup codes must keep leading zeros and ignore mouse-wheel changes.
let digitStringType = 'number';
// #ifdef H5
digitStringType = 'text';
// #endif
export { digitStringType };
