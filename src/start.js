import { createApp } from './server.js';

const port = process.env.PORT || 3000;
createApp().listen(port, () => console.log(`ChatCartPro Avatar Agent listening on ${port}`));
