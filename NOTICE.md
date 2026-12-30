# Third-Party Notices

## Acoustic echo cancellation

`src/client/aec.ts` and the EchoGuard design in `src/client/echo-guard.ts` are
derived from the MIT-licensed acoustic echo cancellation work in:

- [dsh-voice-mode](https://github.com/qishuilalala/dsh-voice-mode) — Copyright (c) 2026 dsh-voice-mode contributors
- [dsh-voice](https://github.com/haoku123/dsh-voice) — Copyright (c) 2026 haoku123

Both upstream projects are licensed under the MIT License:

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Local speech models

Qwen3-ASR is downloaded separately from [Qwen/Qwen3-ASR-1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B)
and remains under its upstream model license. It is not bundled in this MIT
package. Browser system voices are provided by the operating system and are
not redistributed by this project.
