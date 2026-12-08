import { useEffect, useRef, useState } from "react";

const TRANSCRIPTION_URL =
    "https://dev.luvelo.org/CloneOfOutpatient_0112/rest/SpeechToTextAPI/Transcribe";

type RecordingStatus =
    | "idle"
    | "recording"
    | "transcribing";

interface SpeechToTextOptions {
    onTranscription: (text: string) => void;
}

export function useSpeechToText({
    onTranscription
}: SpeechToTextOptions) {

    const [status, setStatus] =
        useState<RecordingStatus>("idle");

    const [error, setError] = useState("");

    const mediaRecorderRef =
        useRef<MediaRecorder | null>(null);

    const streamRef =
        useRef<MediaStream | null>(null);

    const audioChunksRef =
        useRef<Blob[]>([]);

    const busyRef = useRef(false);

    const mountedRef = useRef(true);

    const abortRef =
        useRef<AbortController | null>(null);


    // Release microphone

    function releaseMicrophone() {

        streamRef.current
            ?.getTracks()
            .forEach(track => track.stop());

        streamRef.current = null;

    }


    // Select supported audio format

    function getSupportedMimeType(): string {

        const formats = [
            "audio/webm;codecs=opus",
            "audio/webm",
            "audio/mp4"
        ];

        return formats.find(format =>
            MediaRecorder.isTypeSupported(format)
        ) || "";

    }


    // Generate matching file extension

    function getFileExtension(
        contentType: string
    ): string {

        if (contentType.includes("webm")) {
            return "webm";
        }

        if (contentType.includes("mp4")) {
            return "m4a";
        }

        if (contentType.includes("ogg")) {
            return "ogg";
        }

        if (contentType.includes("wav")) {
            return "wav";
        }

        if (contentType.includes("mpeg")) {
            return "mp3";
        }

        throw new Error("Unsupported audio format.");

    }


    // Send recorded audio directly to OutSystems

    async function transcribeAudio(
        audioBlob: Blob
    ) {

        setStatus("transcribing");

        const controller = new AbortController();

        abortRef.current = controller;

        const timeout = window.setTimeout(
            () => controller.abort(),
            60000
        );

        try {

            if (audioBlob.size === 0) {
                throw new Error("No audio was recorded.");
            }

            const contentType =
                audioBlob.type.split(";")[0];

            const extension =
                getFileExtension(contentType);

            const fileName =
                `recording.${extension}`;

            const response = await fetch(
                TRANSCRIPTION_URL,
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/octet-stream",

                        "X-File-Name":
                            fileName,

                        "X-Audio-Type":
                            contentType
                    },

                    body: audioBlob,

                    signal: controller.signal
                }
            );

            if (!response.ok) {

                throw new Error(
                    `Transcription failed: ${response.status}`
                );

            }

            const text = (await response.text()).trim();

            if (!text) {

                throw new Error(
                    "No speech was detected."
                );

            }

            if (mountedRef.current) {

                onTranscription(text);

            }

        } catch (err) {

            if (mountedRef.current) {

                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to transcribe audio."
                );

            }

        } finally {

            window.clearTimeout(timeout);

            abortRef.current = null;

            busyRef.current = false;

            audioChunksRef.current = [];

            if (mountedRef.current) {
                setStatus("idle");
            }

        }

    }


    // Start microphone recording

    async function startRecording() {

        if (busyRef.current) {
            return;
        }

        busyRef.current = true;

        setError("");

        try {

            if (
                !navigator.mediaDevices?.getUserMedia ||
                typeof MediaRecorder === "undefined"
            ) {

                throw new Error(
                    "Microphone recording is not supported."
                );

            }

            const stream =
                await navigator.mediaDevices.getUserMedia({
                    audio: true
                });

            if (!mountedRef.current) {

                stream.getTracks()
                    .forEach(track => track.stop());

                busyRef.current = false;

                return;

            }

            streamRef.current = stream;

            audioChunksRef.current = [];

            const mimeType = getSupportedMimeType();

            if (!mimeType) {
                throw new Error(
                    "No supported audio format is available."
                );
            }

            const recorder = new MediaRecorder(
                stream,
                { mimeType }
            );

            mediaRecorderRef.current = recorder;


            // Collect recorded audio

            recorder.ondataavailable = event => {

                if (event.data.size > 0) {

                    audioChunksRef.current.push(
                        event.data
                    );

                }

            };


            // Recording stopped

            recorder.onstop = () => {

                const audioBlob = new Blob(
                    audioChunksRef.current,
                    {
                        type: recorder.mimeType
                    }
                );

                releaseMicrophone();

                mediaRecorderRef.current = null;

                if (mountedRef.current) {

                    void transcribeAudio(audioBlob);

                }

            };


            // Recording error

            recorder.onerror = () => {

                recorder.onstop = null;

                releaseMicrophone();

                mediaRecorderRef.current = null;

                audioChunksRef.current = [];

                busyRef.current = false;

                if (mountedRef.current) {

                    setError("Audio recording failed.");

                    setStatus("idle");

                }

            };

            recorder.start();

            setStatus("recording");

        } catch (err) {

            releaseMicrophone();

            busyRef.current = false;

            if (mountedRef.current) {

                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to access microphone."
                );

                setStatus("idle");

            }

        }

    }


    // Stop recording

    function stopRecording() {

        const recorder = mediaRecorderRef.current;

        if (
            recorder &&
            recorder.state === "recording"
        ) {

            recorder.stop();

        }

    }


    // Cleanup when component is removed

    useEffect(() => {

        mountedRef.current = true;

        return () => {

            mountedRef.current = false;

            abortRef.current?.abort();

            const recorder = mediaRecorderRef.current;

            if (recorder) {

                recorder.onstop = null;

                recorder.ondataavailable = null;

                recorder.onerror = null;

                if (recorder.state !== "inactive") {

                    recorder.stop();

                }

            }

            releaseMicrophone();

            audioChunksRef.current = [];

            busyRef.current = false;

        };

    }, []);


    return {

        status,

        error,

        isRecording: status === "recording",

        isTranscribing: status === "transcribing",

        startRecording,

        stopRecording

    };

}