import { decodePeaks } from "@oncesaid/core/peaks";

/**
 * Real speech for the screens that show a voice before there is one: macOS `say` (Samantha, 170
 * words a minute) metered as the recorder meters, stored as `peaks.bin` bytes in hex.
 */

function fromHex(hex: string): number[] {
    const bytes = new Uint8Array(hex.length / 2);
    for (let index = 0; index < bytes.length; index++) {
        bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }
    return decodePeaks(bytes);
}

/** "Long day at the studio. I think I finally know what I want to say to Sam about spring." */
const INTRO =
    "bbd1dcf0eceae7ebeae5d2d6d6bdbadce6e8ecedebeceae8e9e8e2a6742682e5e6e3c5d1cdd0a81685bfe3e5" +
    "e5e6e4ddd4e6e6e5e6e8efefeaebeae3e0dbd3cab77e5c0000000000000000000000e7eff1e9ebd69e6271a5" +
    "e7e5e5e2d9d8c07b818edae7edeae7e4e2c7977b757dd7f5f1f1edeae3ecdfdbe2eaebe9e0e6e3e8e7e2e4e4" +
    "e8e9e4e8e8e9e2dbcadbedf5f6e8e1a67ac0e1ebf0ede9e3e2dac8cadfeeeff1f0ebddd6b77646a3babfe1e2" +
    "c6d6bdbdb5bde7ebedeeede4cb81aecabee1e2cbd4c9c0becceae9e5e5e2e7dfe0e0e6e5e8cdad93f1f4f4f4" +
    "f1eee7b9787fbdc4cac5b88700006adeeef0f1f1edebeae6e1d2c8c6c0af7e2e00";

/** The Record preview's words, from "Long day at the studio" to "it isn't about the". */
const PREVIEW =
    "bbd1dcf0eceae7ebeae5d2d6d6bdbadce6e8ecedebeceae8e9e8e2a6742682e5e6e3c5d1cdd0a81685bfe3e5" +
    "e5e6e4ddd4e6e6e5e6e8efefeaebeae3e0dbd3cab77e5c0000000000000000000000e7eff1e9ebd69e6271a5" +
    "e7e5e5e2d9d8c07b818edae7edeae7e4e2c7977b757dd7f5f1f1edeae3ecdfdbe2eaebe9e0e6e3e8e7e2e4e4" +
    "e8e9e4e8e8e9e2dbcadbedf5f6e8e1a779c0e1ecefedeae3e2dbc8cadeefeff1f1e9dcd4b97947a0bec0e1e2" +
    "c8cac4bebcbbe9ecedefede3cc80b6c2cce1e2c9cdc2bec6cdeae8e6e4e1e5dddee1e5e5e8c3a7a4edf4f4f2" +
    "f0f1e4b0787cc4c5c3c6af82000065deeff0f1f1eeeaeae6e1d2c7c5c0ae7e4200000000000000000000b5d4" +
    "e6edeae1a47aa9c9d0b9e1e2e5dcc9ac8a3d5bc8eae7e8e6dad3ecedf2ece9e6e5dfe1e0e0e1e4eff3f3edef" +
    "d9aa653200a1abb0d0edf0f0dadddfe3e4e2dededbbfa9e7e7e9ecece8d9a55ba3e1e7ebe9eae9e5cd9d6f4d" +
    "96b9cde6e8e9e5bea2cae6e9d9cfd5d3cbc8b7e0e9e6eff0eeece8e8e2d5cfc79f8872300000000000000000" +
    "00cfe6e6e9e1e0e0e3eee4e5e5bbd2e2e4e3afdde6e7ddc9cdc2d8eae9d9d5a6afdae6c7a6a4edf3f1f0edeb" +
    "e2bb79560060bbe9e9e2ebefeeece9e7e2d3cac1aa9b914600";

export const INTRO_VOICE = fromHex(INTRO);
export const PREVIEW_VOICE = fromHex(PREVIEW);
