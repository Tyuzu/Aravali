import { getState } from "../../../state/state.js";
import Button, { ButtonOptions } from "../../../components/base/Button.js";
import { toggleAction } from "../../beats/toggleFollows.js";
import { meChat } from "../../mechat/plugnplay.js";
import { reportEntity } from "../../reporting/reporting.js";
import { logout } from "../../auth/authService.js";
import { navigate } from "../../../routes/navigate.js";

import type { UserProfile } from "../profileGenHelpers.js";

export function FollowUser(followBtn: HTMLButtonElement, userId: string | number): void {
    toggleAction({
        entityId: userId,
        entityType: "user",
        button: followBtn,
        apiPath: "/subscribes/",
        labels: { on: "Unfollow", off: "Follow" },
        actionName: "followed"
    });
}

export function createProfileActions(profile: UserProfile, isLoggedIn: boolean): HTMLDivElement {
    const profileActions = document.createElement("div");
    profileActions.className = "profile-actions";

    // Prefer the auth alias `userid` which normalizes user id whether `user` is a string or object
    const currentUser = getState("userid") || (getState("user") && typeof getState("user") === "string" ? getState("user") : getState("user")?.userid);

    if (String(profile.userid) === String(currentUser)) {
        const logoutOptions: ButtonOptions = {
            title: "Logout",
            id: "logout-btn",
            events: { click: async () => await logout() },
            classes: "logout-btn"
        };
        const logoutButton = Button(logoutOptions);
        profileActions.appendChild(logoutButton);

        const editOptions: ButtonOptions = {
            title: "Edit Profile",
            id: "edit-profile-btn",
            classes: "btn edit-btn",
            "data-action": "edit-profile"
        };
        const editButton = Button(editOptions);
        profileActions.appendChild(editButton);

        const authUser = getState("user") as Record<string, unknown> | string | null;
        const isVendor = profile.is_vendor === true
            || profile.vendor_profile != null
            || (typeof authUser === "object" && authUser !== null && authUser.is_vendor === true);

        if (isVendor) {
            const dashboardButton = Button({
                title: "Vendor Dashboard",
                id: "vendor-dashboard-btn",
                classes: "btn vendor-dashboard-btn buttonx",
                events: { click: () => void navigate("/vendors/dashboard") }
            });
            profileActions.appendChild(dashboardButton);
        }
    }

    if (isLoggedIn && profile.userid !== undefined && String(profile.userid) !== String(currentUser)) {
        const followButton = Button({
            title: profile.is_following ? "Unfollow" : "Follow",
            id: "follow-btn",
            classes: "btn follow-button",
            styles: { backgroundColor: "green" },
            "data-action": "toggle-follow",
            "data-userid": String(profile.userid)
        });
        followButton.addEventListener("click", () => FollowUser(followButton, profile.userid as string | number));
        profileActions.appendChild(followButton);

        const sendMessageOptions: ButtonOptions = {
            title: "Send Message",
            id: "send-msg",
            events: {
                click: () => meChat(profile.userid as string | number, "user", currentUser)
            },
            classes: "buttonx"
        };
        const sendMessagebtn = Button(sendMessageOptions);
        profileActions.appendChild(sendMessagebtn);

        const reportOptions: ButtonOptions = {
            title: "Report",
            id: "report-btn",
            events: {
                click: () => reportEntity(String(profile.userid), "user")
            },
            classes: "report-btn"
        };
        const reportButton = Button(reportOptions);
        profileActions.appendChild(reportButton);
    }

    return profileActions;
}
