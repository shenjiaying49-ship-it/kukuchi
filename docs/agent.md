# KukuChi Agent and system implementation

This note records the implementation in the web and WeChat mini-program prototypes. The runnable release and the fixture assets accompany the MKT5018 technical write-up.

## 6.1 Architecture

The web interface and mini-program capture typed messages, screenshots and transcriptions. The assistant normalizes inputs into supported intents and a list of ingredient, quantity and unit values. The inventory layer stores user-confirmed batches. The planner combines a recipe library with current inventory and settings to allocate meals. The web prototype stores data in the current browser. The mini-program stores inventory in device-local storage. The included Node services handle optional recognition and community features.

~~~mermaid
flowchart TD
    A["Typed message, screenshot or transcription"] --> B["Input interpretation"]
    B --> Q["Inventory query"]
    B --> C["Editable inventory draft"]
    C --> D["User confirms actual amount"]
    D --> E["Update inventory batches"]
    B --> F["Weekly plan request"]
    E --> F
    F --> G["Check exclusions, equipment and available quantities"]
    G --> H["Feasible meals and missing ingredients"]
    H --> I["Confirm actual consumption"]
    I --> E
~~~

The public web version runs the browser-side stock and rule-based planner. Its files are static. The macOS preview provides the local OCR route. The WeChat service can be configured with cloud recognition credentials. The source includes an optional community worker and database schema.

## 6.2 Workflow and orchestration

| Step | Input | Output |
| --- | --- | --- |
| Interpret | A typed command or speech transcription | A stock query, an editable stock addition or deduction, a weekly plan request or a clarification |
| Recognize items | Image bytes or recognized text lines | Candidate names, amounts and units |
| Confirm stock | Candidate rows and the user’s actual remaining amount | Updated inventory batches |
| Plan | Inventory, household size, exclusions, equipment, recipe library and away meals | Assigned meals and slots still awaiting ingredients |
| Record a meal | A recipe and confirmed actual use | An updated meal record and deductions from available batches |

The cloud vision prompt instructs the model to extract visible ingredients, ignore order metadata and personal details, and return an `items` array. Each item contains a Chinese ingredient name, an amount or null, and a unit from the supported vocabulary. The prompt is in [食材识别服务.cjs](../食材识别服务.cjs). The local assistant uses built-in routing rules. A weekly planning request hands off to the recipe allocation function.

## 6.3 Models and tools

| Tool | Role | Verified scope |
| --- | --- | --- |
| Apple Vision plus quantity parser | Read order or shopping-list screenshots in the macOS preview | A synthetic three-item order passed the local recognition endpoint and the browser confirmation flow |
| Intent and ingredient rules | Process known inventory commands and basic quantities | Covered by web and mini-program regression cases using synthetic inputs |
| Browser SpeechRecognition | Return a transcript for the same rules | Availability depends on the browser. Regression coverage starts with the transcript |
| Qwen3-VL-Plus | Configurable image recognition in the mini-program service | The integration path is implemented. Live cloud tests remain pending |
| Qwen3-ASR-Flash | Configurable audio transcription in the mini-program service | The integration path is implemented. Live cloud tests remain pending |

## 6.4 Multimodal processing

The macOS preview accepts PNG, JPEG and WebP files through `POST /api/stock/recognize`, up to five megabytes. Its parser extracts explicit amounts and units and ignores totals and unsupported rows. With the [synthetic order](../demo/sample-order.png), it returned six eggs, 300 g of broccoli and two tomatoes. The tofu line had no quantity and was left out of the extracted list. The draft exposes both the recognized amount and the editable remaining amount.

The mini-program sends an image or an MP3 recording to `POST /parse`. With a configured vision model, missing quantities remain editable. The speech route uses the transcript as input to the same ingredient parser. A user can continue with typed or manual input if a browser or service cannot recognize the upload.

## 6.5 Inventory and recipe rules

Inventory records contain an ingredient name, unit, amount, category and storage fields. Optional purchase and use-by dates distinguish batches. The planner uses the recipe requirements and remaining quantities across the week, adjusted for household size, cooking tools and dietary exclusions. It skips dining-out slots and prioritizes batches marked for earlier use. Planning does not consume inventory. A confirmed meal records actual use and subtracts the corresponding quantity. For group meals, the planner distributes the requested servings across distinct compatible recipes as inventory permits. The meal and daily nutrition estimates scale the listed ingredient quantities against reference composition data and use recorded quantities for completed meals.

## 6.6 Validation and safeguards

The assistant stages inventory mutations for user confirmation. When a required amount exceeds the available stock, a deduction is rejected and the shortfall is shown. The planner checks ingredients and equipment before assigning a recipe, preserves completed meals and leaves unfillable slots pending. The tests cover stock shortages, exclusion of incompatible recipes, batch usage order, completed meals, dining-out logic and recognized order rows. Configured model credentials belong in the Node service environment.

## 6.7 End-to-end demonstration

1. Set one diner and select a pot and pan. Confirm 170 g of noodles as starting inventory.
2. Upload the synthetic order in the macOS preview. Verify six eggs, 300 g of broccoli and two tomatoes.
3. Edit the egg count to four and confirm. Send the weekly-plan request from the assistant.
4. The verified run assigned two tomato-and-egg noodle meals. The 19 remaining slots stayed pending.

The [result screenshot](../demo/verified-weekly-plan.png) shows the confirmed result. The current release passes 39 automated cases with `node --test 验证排餐.cjs`. The fixture validates the workflow. Recognition accuracy across retailers, live cloud recognition and real user outcomes require separate evidence.
