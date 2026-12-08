import { useSpeechToText } from "../useSpeechToText";

import "./SpeechToTextButton.css";

interface SpeechToTextButtonProps {

    onTranscription: (text: string) => void;

    disabled?: boolean;

}

export default function SpeechToTextButton({

    onTranscription,

    disabled = false

}: SpeechToTextButtonProps) {

    const {

        error,

        isRecording,

        isTranscribing,

        startRecording,

        stopRecording

    } = useSpeechToText({

        onTranscription

    });


    return (

        <div className="lv-speech-wrapper">

            <button

                type="button"

                className={[
                    "lv-speech-button",
                    isRecording ? "is-recording" : "",
                    isTranscribing ? "is-transcribing" : ""
                ].filter(Boolean).join(" ")}

                disabled={
                    isTranscribing ||
                    (disabled && !isRecording)
                }

                aria-label={
                    isRecording
                        ? "Stop recording"
                        : "Start voice recording"
                }

                title={
                    isRecording
                        ? "Stop recording"
                        : isTranscribing
                            ? "Transcribing audio"
                            : "Speak to Luvelo AI"
                }

                onClick={(event) => {

                    event.preventDefault();

                    event.stopPropagation();

                    if (isRecording) {

                        stopRecording();

                    } else {

                        void startRecording();

                    }

                }}

            >

                {isTranscribing ? (

                    <span className="lv-speech-spinner" />

                ) : isRecording ? (

                    <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                    >

                        <rect
                            x="6"
                            y="6"
                            width="12"
                            height="12"
                            rx="2"
                        />

                    </svg>

                ) : (

                    <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >

                        <rect
                            x="9"
                            y="2"
                            width="6"
                            height="13"
                            rx="3"
                        />

                        <path d="M5 10v2a7 7 0 0 0 14 0v-2" />

                        <path d="M12 19v3" />

                        <path d="M8 22h8" />

                    </svg>

                )}

            </button>


            {isRecording && (

                <div
                    className="lv-speech-status"
                    role="status"
                >

                    <span className="lv-recording-dot" />

                    Recording...

                </div>

            )}


            {isTranscribing && (

                <div
                    className="lv-speech-status"
                    role="status"
                >

                    Transcribing...

                </div>

            )}


            {error && (

                <div
                    className="lv-speech-error"
                    role="alert"
                >

                    {error}

                </div>

            )}

        </div>

    );

}