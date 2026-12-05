import { AppRoute } from "./routeTypes.js";

export const toolsRoutes: AppRoute[] = [
  /* =======================================================
     MEDIA EDITORS & SUITE HUB
  ======================================================= */
  {
    path: "/tools/media-suite",
    component: () =>
      import(
        "../../pages/tools/editors/mediaEditors.js"
      ),
    functionName: "MediaEditor",
    meta: {
      title: "Online Media & File Suite - Free Image, Video, Audio & Document Tools",
      description: "Discover our comprehensive suite of online media tools. Edit, convert, compress, and scan files directly in your browser with zero downloads.",
      keywords: "online media suite, free image editor, video editor online, media converters, document scanner web"
    }
  },

  /* =======================================================
     EDITORS (IMAGE, VIDEO, AUDIO, PDF)
  ======================================================= */
  {
    path: "/tools/online-image-editor",
    component: () =>
      import(
        "../../pages/tools/editors/imageEditor.js"
      ),
    functionName: "ImageEditor",
    meta: {
      title: "Free Online Image Editor - Crop, Filter & Enhance Photos",
      description: "Edit your photos instantly with our free online image editor. Crop, resize, apply filters, and enhance pictures right in your browser.",
      keywords: "online photo editor, free image enhancer, crop image online, photo filters"
    }
  },
  {
    path: "/tools/online-video-editor",
    component: () =>
      import(
        "../../pages/tools/editors/videoEditor.js"
      ),
    functionName: "VideoEditor",
    meta: {
      title: "Free Online Video Editor - Trim, Cut & Edit Videos Fast",
      description: "Trim, cut, and edit your videos online with ease. No watermarks, no complicated software installation required.",
      keywords: "online video editor, free video trimmer, cut video online, web video maker"
    }
  },
  {
    path: "/tools/online-audio-editor",
    component: () =>
      import(
        "../../pages/tools/editors/audioEditor.js"
      ),
    functionName: "AudioEditor",
    meta: {
      title: "Free Online Audio Editor - Cut, Trim & Mix Audio Tracks",
      description: "Edit audio files directly in your browser. Cut tracks, adjust volume levels, fade in/out, and export clean MP3 or WAV files.",
      keywords: "online audio editor, trim mp3 online, free audio cutter, wave editor web"
    }
  },
  {
    path: "/tools/online-pdf-editor",
    component: () =>
      import(
        "../../pages/tools/editors/pdfEditor.js"
      ),
    functionName: "PDFEditor",
    meta: {
      title: "Online PDF Editor - Edit, Annotate & Modify PDFs Free",
      description: "Edit, annotate, add text, sign, and rearrange pages in your PDF files directly in your browser—fast, free, and without installing software.",
      keywords: "online pdf editor, edit pdf online, free pdf editor, annotate pdf, modify pdf, sign pdf online"
    }
  },

  /* =======================================================
     DEDICATED CONVERTERS
  ======================================================= */
  {
    path: "/tools/online-image-converter",
    component: () =>
      import(
        "../../pages/tools/converters/imageConverter.js"
      ),
    functionName: "ImageConverter",
    meta: {
      title: "Free Online Image Converter - PNG, JPG, WebP & AVIF",
      description: "Batch convert images between PNG, JPEG, WebP, AVIF, and SVG formats instantly with zero quality loss.",
      keywords: "online image converter, png to jpg, convert webp, batch image converter"
    }
  },
  {
    path: "/tools/online-video-converter",
    component: () =>
      import(
        "../../pages/tools/converters/videoConverter.js"
      ),
    functionName: "VideoConverter",
    meta: {
      title: "Free Online Video Converter - MP4, MOV, MKV & WebM",
      description: "Transcode your videos quickly between MP4, MOV, MKV, AVI, and animated GIFs directly in your browser.",
      keywords: "online video converter, mp4 converter, convert mov to mp4, web video converter"
    }
  },
  {
    path: "/tools/online-audio-converter",
    component: () =>
      import(
        "../../pages/tools/converters/audioConverter.js"
      ),
    functionName: "AudioConverter",
    meta: {
      title: "Free Online Audio Converter - MP3, WAV, AAC & FLAC",
      description: "Convert audio files between MP3, WAV, FLAC, AAC, OGG, and extract audio tracks from video files effortlessly.",
      keywords: "online audio converter, mp3 converter, wav to mp3, extract audio from video"
    }
  },
  {
    path: "/tools/online-document-converter",
    component: () =>
      import(
        "../../pages/tools/converters/documentConverter.js"
      ),
    functionName: "DocumentConverter",
    meta: {
      title: "Online Document & eBook Converter - PDF, DOCX, EPUB & TXT",
      description: "Convert documents and eBooks seamlessly between PDF, DOCX, Markdown, TXT, EPUB, and CSV formats.",
      keywords: "document converter, pdf to docx, epub converter, convert markdown to pdf"
    }
  },
  {
    path: "/tools/online-archive-converter",
    component: () =>
      import(
        "../../pages/tools/converters/archiveConverter.js"
      ),
    functionName: "ArchiveConverter",
    meta: {
      title: "Online Archive & Compression Tool - ZIP, TAR & Unit Converter",
      description: "Create or extract ZIP and TAR archives and convert file sizing units or aspect ratios right in your browser.",
      keywords: "online zip extractor, archive maker, file compressor web, unit converter"
    }
  },

  /* =======================================================
     UTILITIES & SCANNERS
  ======================================================= */
  {
    path: "/tools/online-document-scanner",
    component: () =>
      import(
        "../../pages/tools/editors/scanEditor.js"
      ),
    functionName: "ScanEditor",
    meta: {
      title: "Online Document Scanner - Scan & Convert Papers to PDF",
      description: "Transform your physical documents into clean digital PDFs instantly using our online document scanner tool.",
      keywords: "online document scanner, scan to pdf, paper scanner web app, document deskew"
    }
  },
  {
    path: "/tools/online-ocr-scanner",
    component: () =>
      import(
        "../../pages/tools/utilities/ocrScanner.js"
      ),
    functionName: "OcrScanner",
    meta: {
      title: "Image to Text OCR Converter - Extract Text from Photos",
      description: "Extract editable text from scanned documents, screenshots, and photos instantly with high accuracy.",
      keywords: "ocr online, image to text converter, extract text from screenshot, optical character recognition"
    }
  },
  {
    path: "/tools/online-media-compressor",
    component: () =>
      import(
        "../../pages/tools/utilities/mediaCompressor.js"
      ),
    functionName: "MediaCompressor",
    meta: {
      title: "Free Media Compressor - Shrink Image, Video & PDF Sizes",
      description: "Reduce image, video, and PDF file sizes up to 80% without noticeable quality loss directly in your browser.",
      keywords: "media compressor, compress image online, compress pdf size, reduce video file size"
    }
  },
  {
    path: "/tools/online-screen-recorder",
    component: () =>
      import(
        "../../pages/tools/utilities/screenRecorder.js"
      ),
    functionName: "ScreenRecorder",
    meta: {
      title: "Online Screen & Webcam Recorder - Free Browser Capture",
      description: "Record your computer screen, browser window, or webcam directly in your browser with zero installation required.",
      keywords: "online screen recorder, webcam recorder, record screen browser, free video capture"
    }
  },
  {
    path: "/tools/online-qr-generator",
    component: () =>
      import(
        "../../pages/tools/utilities/qrGenerator.js"
      ),
    functionName: "QrGenerator",
    meta: {
      title: "QR Code Generator & Barcode Studio - Create Custom QRs",
      description: "Generate customized QR codes with logos, colors, and frames for URLs, Wi-Fi, vCards, and more.",
      keywords: "qr code generator, custom qr code, barcode maker, qr studio online"
    }
  }
];