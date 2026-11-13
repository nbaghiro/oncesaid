import { router } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { IconButton } from "./icon-button.tsx";
import { PageHeader } from "./page-header.tsx";
import { TYPE } from "./paper.ts";
import { Sheet } from "./sheet.tsx";

/** Stands in for a screen until its builder replaces it. Removed once every screen exists. */
export function Placeholder({ title, tabs = false }: { title: string; tabs?: boolean }) {
    return (
        <Sheet tabs={tabs}>
            <PageHeader
                kicker="Oncesaid"
                title={title}
                leading={
                    tabs ? undefined : (
                        <IconButton
                            icon="back"
                            label="Back"
                            testID="placeholder-back"
                            onPress={() => router.back()}
                        />
                    )
                }
            />
            <Text style={styles.body}>This screen isn&apos;t built yet.</Text>
        </Sheet>
    );
}

const styles = StyleSheet.create({ body: TYPE.body });
