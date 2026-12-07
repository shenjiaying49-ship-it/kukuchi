#import <Foundation/Foundation.h>
#import <Vision/Vision.h>

int main(void) {
    @autoreleasepool {
        NSData *image = [NSFileHandle.fileHandleWithStandardInput readDataToEndOfFile];
        VNRecognizeTextRequest *request = [VNRecognizeTextRequest new];
        request.usesCPUOnly = YES;
        request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        request.recognitionLanguages = @[@"zh-Hans", @"en-US"];

        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithData:image options:@{}];
        NSError *error = nil;
        if (![handler performRequests:@[request] error:&error]) {
            fprintf(stderr, "%s\n", error.localizedDescription.UTF8String ?: "Vision 无法在当前环境处理图像");
            return 1;
        }

        NSMutableArray<NSString *> *lines = [NSMutableArray array];
        for (VNRecognizedTextObservation *observation in request.results) {
            NSString *text = [observation topCandidates:1].firstObject.string;
            if (text) [lines addObject:text];
        }

        NSData *output = [NSJSONSerialization dataWithJSONObject:lines options:0 error:NULL];
        if (!output) return 1;
        [NSFileHandle.fileHandleWithStandardOutput writeData:output];
    }
    return 0;
}
