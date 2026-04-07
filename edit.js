const fs = require('fs');
const path = require('path');

const localStoragePath = path.join(__dirname, 'src', 'lib', 'localStorage.ts');
let localStorageContent = fs.readFileSync(localStoragePath, 'utf8');

localStorageContent = localStorageContent.replace(/groups: Record<string, any>;\r?\n\s*/, '');
localStorageContent = localStorageContent.replace(/GROUPS: 'collage_groups',\r?\n\s*/, '');
// Remove Groups management
const groupsStart = localStorageContent.indexOf('  // Groups management');
const usersStart = localStorageContent.indexOf('  // Users management');
if (groupsStart !== -1 && usersStart !== -1) {
  localStorageContent = localStorageContent.substring(0, groupsStart) + localStorageContent.substring(usersStart);
}

localStorageContent = localStorageContent.replace(/localStorage\.removeItem\(this\.STORAGE_KEYS\.GROUPS\);\r?\n\s*/, '');
// Remove clearGroups
const clearGroupsStart = localStorageContent.indexOf('  // Clear groups data specifically');
const getStorageUsageStart = localStorageContent.indexOf('  // Get localStorage usage info');
if (clearGroupsStart !== -1 && getStorageUsageStart !== -1) {
  localStorageContent = localStorageContent.substring(0, clearGroupsStart) + localStorageContent.substring(getStorageUsageStart);
}

localStorageContent = localStorageContent.replace(/\s*groups: this\.loadGroups\(\),\r?\n/, '');
localStorageContent = localStorageContent.replace(/\s*if \(data\.groups\) \{\r?\n\s*this\.saveGroups\(data\.groups\);\r?\n\s*\}/, '');

fs.writeFileSync(localStoragePath, localStorageContent);
console.log('localStorage.ts updated');

const collageContextPath = path.join(__dirname, 'src', 'context', 'CollageContext.tsx');
let collageContextContent = fs.readFileSync(collageContextPath, 'utf8');

collageContextContent = collageContextContent.replace(/import \{ LocalStorageService \} from '@\/lib\/localStorage';\r?\n/, '');

const loadGroupsStart = collageContextContent.indexOf('  // Load groups from API or localStorage');
const saveGroupsStart = collageContextContent.indexOf('  // Save groups to localStorage');
const createGroupStart = collageContextContent.indexOf('  const createGroup = useCallback');

if (loadGroupsStart !== -1 && saveGroupsStart !== -1 && createGroupStart !== -1) {
  const newLoadGroups = `  // Load groups from API on mount and when auth state changes
  useEffect(() => {
    const loadGroups = async () => {
      setIsLoading(true);
      setError(null);

      try {
        if (isAuthenticated && user?.isLeader) {
          try {
            const apiGroups = await groupApi.getGroups();
            const formattedGroups: Record<string, Group> = {};

            apiGroups.data.forEach((group: any) => {
              const id = group._id || group.id;
              formattedGroups[id] = convertDates(group);
            });

            setGroups(formattedGroups);
          } catch (error) {
            console.error('API get groups failed:', error);
            setError('Failed to load groups');
            setGroups({});
          }
        } else if (isAuthenticated && user?.groupId) {
          try {
            const groupData = await groupApi.getGroupById(user.groupId);
            if (groupData) {
              const formattedGroup = convertDates(groupData);
              setGroups({ [formattedGroup.id]: formattedGroup });
            }
          } catch (error) {
            console.error('API get group failed:', error);
            setError('Failed to load group');
            setGroups({});
          }
        } else {
          setGroups({});
        }
      } catch (error) {
        console.error('Error loading groups:', error);
        setError('Failed to load groups');
        setGroups({});
      } finally {
        setIsLoading(false);
      }
    };

    loadGroups();
  }, [isAuthenticated, user]);

`;
  collageContextContent = collageContextContent.substring(0, loadGroupsStart) + newLoadGroups + collageContextContent.substring(createGroupStart);
}

const createGroupFallbackRegExp = /try \{\r?\n\s*\/\/ Try API first\r?\n\s*try \{(.*?)\} catch \(error\) \{\r?\n\s*console\.warn\('API create group failed.*?return id;\r?\n\s*\}\r?\n\s*\} catch \(error\)/s;
collageContextContent = collageContextContent.replace(createGroupFallbackRegExp, (match, tryBlock) => {
  return `try {\n      const newGroupData = await groupApi.createGroup(groupData as any);\n      const formattedGroup = convertDates(newGroupData);\n\n      setGroups(prev => ({\n        ...prev,\n        [formattedGroup.id]: formattedGroup\n      }));\n\n      return formattedGroup.id;\n    } catch (error)`;
});

const joinGroupFallbackRegExp = /try \{\r?\n\s*\/\/ Try API first\r?\n\s*try \{(.*?)\} catch \(error\) \{\r?\n\s*console\.warn\('API join group failed.*?return true;\r?\n\s*\}\r?\n\s*\} catch \(error\)/s;
collageContextContent = collageContextContent.replace(joinGroupFallbackRegExp, (match, tryBlock) => {
  return `try {\n      await groupApi.joinGroup(groupId, memberData as any);\n\n      // Refresh group data after joining\n      const updatedGroupData = await groupApi.getGroupById(groupId);\n      const formattedGroup = convertDates(updatedGroupData);\n\n      setGroups(prev => ({\n        ...prev,\n        [groupId]: formattedGroup\n      }));\n\n      return true;\n    } catch (error)`;
});

const getAllGroupsFallbackRegExp = /try \{\r?\n\s*\/\/ Try API first\r?\n\s*try \{(.*?)\} catch \(error\) \{\r?\n\s*console\.warn\('API get all groups failed.*?return Object\.values\(currentGroups\);\r?\n\s*\}\r?\n\s*\} catch \(error\)/s;
collageContextContent = collageContextContent.replace(getAllGroupsFallbackRegExp, (match, tryBlock) => {
  return `try {\n      const apiGroups = await groupApi.getGroups();\n      const formattedGroups = apiGroups.data.map((group: any) => convertDates(group));\n\n      // Update local cache\n      const groupsMap: Record<string, Group> = {};\n      formattedGroups.forEach(group => {\n        groupsMap[group.id] = group;\n      });\n\n      setGroups(groupsMap);\n      return formattedGroups;\n    } catch (error)`;
});

const updateGroupFallbackRegExp = /try \{\r?\n\s*\/\/ Try API first\r?\n\s*try \{(.*?)\} catch \(error\) \{\r?\n\s*console\.warn\('API update group failed.*?\}\);\r?\n\s*\}\r?\n\s*\} catch \(error\)/s;
collageContextContent = collageContextContent.replace(updateGroupFallbackRegExp, (match, tryBlock) => {
  return `try {\n      await groupApi.updateGroup(groupId, updates);\n\n      // Refresh group data after updating\n      const updatedGroupData = await groupApi.getGroupById(groupId);\n      const formattedGroup = convertDates(updatedGroupData);\n\n      setGroups(prev => ({\n        ...prev,\n        [groupId]: formattedGroup\n      }));\n    } catch (error)`;
});

fs.writeFileSync(collageContextPath, collageContextContent);
console.log('CollageContext.tsx updated');
