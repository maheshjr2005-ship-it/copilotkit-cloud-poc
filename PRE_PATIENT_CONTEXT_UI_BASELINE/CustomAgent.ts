
import { AbstractAgent } from "@ag-ui/client";
import {
  EventType,
  type BaseEvent,
  type RunAgentInput,
} from "@ag-ui/core";
import { Observable } from "rxjs";

const API_URL =
  "https://luvelo-af-1-dev.outsystems.app/PatientCareAgent/rest/PatientCareAgent/CallPatientCareAgent";

export class CustomAgent extends AbstractAgent {
  override run(input: RunAgentInput): Observable<BaseEvent> {
    return new Observable<BaseEvent>((subscriber) => {
      const controller = new AbortController();

      const execute = async () => {
        try {
          subscriber.next({
            type: EventType.RUN_STARTED,
            threadId: input.threadId,
            runId: input.runId,
          });

          const lastMessage = [...input.messages]
            .reverse()
            .find((message) => message.role === "user");

          const userInput =
            typeof lastMessage?.content === "string"
              ? lastMessage.content
              : "";

          if (!userInput.trim()) {
            throw new Error("User message is empty.");
          }

          const requestBody = {
            UserInput: userInput,
            SessionId: input.threadId,
            IsAttachmentPresent: false,
            Attachment: [],
            ProviderUUID: "",
          };

          const response = await fetch(API_URL, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "text/plain",
            },
            body: JSON.stringify(requestBody),
            signal: controller.signal,
          });

          if (!response.ok) {
            throw new Error(`ODC API error: ${response.status}`);
          }

          const result = await response.text();

          const messageId = crypto.randomUUID();

          subscriber.next({
            type: EventType.TEXT_MESSAGE_START,
            messageId,
            role: "assistant",
          });

          subscriber.next({
            type: EventType.TEXT_MESSAGE_CONTENT,
            messageId,
            delta: result,
          });

          subscriber.next({
            type: EventType.TEXT_MESSAGE_END,
            messageId,
          });

          subscriber.next({
            type: EventType.RUN_FINISHED,
            threadId: input.threadId,
            runId: input.runId,
          });

          subscriber.complete();
        } catch (error) {
          if (controller.signal.aborted) return;

          subscriber.next({
            type: EventType.RUN_ERROR,
            message:
              error instanceof Error
                ? error.message
                : "Unable to connect to ODC Agent.",
          });

          subscriber.complete();
        }
      };

      void execute();

      return () => controller.abort();
    });
  }
}
