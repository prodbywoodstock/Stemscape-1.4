# Stemscape 1.4

A free, open-source MIDI and audio visualizer. Drop in MIDI, audio or both to create a looping vertical video.

![All 9 themes](preview.png)

- **City** includes Metro map.
- **Nature** includes Botanical and Solar System.
- **Engineering** includes Mechanical Watch and Car Blueprint.
- **Technical** includes Recalc, Punchcard, Patchbay and Assembly.

- **Preview sound** plays the song only while you hover over a theme. Other cards stay still.
- **Batch export** opens the multi-theme controls. Tick the cards you want to render.
- **Notes** maps each pitch to a visible object. **Hybrid** uses the recording to animate the scene while keeping note timing. **Frequencies** uses the recording alone to drive the scene.
- **Edit history** supports Ctrl+Z to undo and Ctrl+Alt+Z or Ctrl+Shift+Z to redo.
- **Fullscreen** opens with F in the editor. Press Escape to return.
- **Loop selection** uses the two blue handles. The selection applies to preview and export. Reset range restores the full song.
- **Promotional mode** fades a Stemscape card into the final 2.5 seconds or 35% of shorter clips, whichever is less. It credits prodbywoodstock and says Link in bio, so add your own bio link before posting.
- **Your own colours** for every stem, saved as styles, or press **Surprise me**
- **MIDI + audio** shows the exact notes with your real recording
- **Audio alone** works too: vocals, melody, harmony, bass and drums are picked out by ear (an estimate, not perfect)
- **BPM and key** are read from the MIDI or predicted, and can be edited
- **Stems** can be renamed, hidden, muted or removed one by one
- **Velocity and glides** from the MIDI: hard notes look bigger, and a slide travels from note to note (pitch wheel or overlapping notes)
- **Safe for posting**: titles and notes stay clear of the buttons and captions of Shorts, Reels and TikTok
- **Frequencies**: the same pictures can show the spectrum, from sub bass to highs, instead of the notes
- **Text hidden** removes the header while keeping the pitch labels. The interface brightness toggle is independent of each theme’s light and dark looks.
- **Locks** keep what you like when you press Surprise me
- **Solo moments**: when only one stem plays for a beat or more, the others fade away
- **Camera** shots that follow the music, with closeness, speed, beat punch and sway
- **MP4 export** at 1080 × 1920 or 720 × 1280, 24/30/60 fps and 6/12/24 Mbps with AAC audio: one theme, or every theme you tick in one go

Everything runs in your browser. Your files are never uploaded.

## Use it

Open the page, drop your files, pick a theme, press **Export MP4**. Use a recent Chrome or Edge for the export.
Choose a folder when the browser supports it, or use **Ask after rendering** to save each finished MP4. **Browser downloads** follows your browser settings.
On a Mac without a folder picker, use the finished video's download link or Share when available. Enable the browser's download location prompt to choose a destination each time.
In those browsers you can also install it as an app, from the button in the address bar.

To run it on your own computer, download this folder and start any local web server in it, for example:

```
python -m http.server 8000
```

Then open http://localhost:8000.

## Make your own theme

A theme is one file in `scenes/`. Copy `scenes/template.js`, add it to `index.html`, and read [SCENES.md](SCENES.md).
It is plain JavaScript: no libraries, nothing to build.

## License

[MIT](LICENSE)
