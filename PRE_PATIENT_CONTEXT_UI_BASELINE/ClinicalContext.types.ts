export interface LabResultRecord {
    Id: number;
    PatientHealthId: string;
    TestName: string;
    ResultValue: number;
    Unit: string;
    ReferenceRange: string;
    Status: string;
    TestDate: string;
}

export interface ClinicalApplicationContext {
    contextVersion: number;
    application: string;
    screen: string;
    screenTitle: string;
    activeTab: string;
    patientHealthId: string;

    data: {
        labResults: {
            LabResult: LabResultRecord;
        }[];
    };
}

export const DEFAULT_CLINICAL_CONTEXT: ClinicalApplicationContext = {
    contextVersion: 1,
    application: "",
    screen: "",
    screenTitle: "",
    activeTab: "",
    patientHealthId: "",
    data: {
        labResults: []
    }
};

declare global {
    interface Window {
        LuveloClinicalContext?: ClinicalApplicationContext;
    }
}