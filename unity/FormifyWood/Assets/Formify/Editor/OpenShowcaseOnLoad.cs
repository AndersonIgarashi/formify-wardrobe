using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Formify.Wood.Editor
{
    /// <summary>
    /// A fresh clone has no record of the last open scene, so the Editor starts on an empty
    /// untitled one. This opens the showcase instead, once per Editor session and only while
    /// that empty scene is untouched.
    /// </summary>
    [InitializeOnLoad]
    static class OpenShowcaseOnLoad
    {
        const string SessionKey = "Formify.Wood.OpenedShowcase";

        static OpenShowcaseOnLoad()
        {
            if (Application.isBatchMode || SessionState.GetBool(SessionKey, false)) return;
            EditorApplication.delayCall += Open;
        }

        static void Open()
        {
            SessionState.SetBool(SessionKey, true);
            if (EditorApplication.isPlayingOrWillChangePlaymode) return;

            Scene active = SceneManager.GetActiveScene();
            bool untouchedDefault = SceneManager.sceneCount == 1 && string.IsNullOrEmpty(active.path) && !active.isDirty;
            if (untouchedDefault) EditorSceneManager.OpenScene(ShowcaseScene.ScenePath, OpenSceneMode.Single);
        }
    }
}
